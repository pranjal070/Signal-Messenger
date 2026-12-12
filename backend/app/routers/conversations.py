"""Conversations: list, direct (get-or-create), groups, member management, messages, read receipts."""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Conversation, ConversationMember, Message, User, utcnow
from ..schemas import (AddMembersIn, DirectConversationIn, GroupCreateIn, GroupUpdateIn, MessageIn, RoleIn, DisappearIn)
from ..services import chat, relations
from ..services.bot import maybe_trigger_bot
from ..utils.security import get_current_user
from ..websocket import manager

router = APIRouter(prefix="/conversations", tags=["conversations"])


@router.get("")
def list_conversations(q: str | None = Query(default=None, max_length=60), user: User = Depends(get_current_user),
                       db: Session = Depends(get_db)):
    """All conversations for the user, newest activity first. `q` filters by name/member/last message."""
    ids = list(db.scalars(select(ConversationMember.conversation_id).where(ConversationMember.user_id == user.id)))
    convs = [chat.ser_conversation(db, c, user.id) for c in
             (chat.load_conversation(db, i) for i in ids if not relations.is_hidden_from(db, i, user.id)) if c is not None]
    if q:
        t = q.lower()

        def hit(c: dict) -> bool:
            names = [c["name"] or ""] + [m["user"]["display_name"] + " " + m["user"]["username"]
                                         for m in c["members"] if m["user"]["id"] != user.id or c["type"] == "group"]
            last = c["last_message"]["body"] if c["last_message"] else ""
            return any(t in n.lower() for n in names) or t in last.lower()
        convs = [c for c in convs if hit(c)]
    convs.sort(key=lambda c: (c["last_message"]["created_at"] if c["last_message"] else c["created_at"]), reverse=True)
    return convs


@router.post("/direct")
async def get_or_create_direct(body: DirectConversationIn, user: User = Depends(get_current_user),
                               db: Session = Depends(get_db)):
    if body.user_id == user.id:
        raise HTTPException(422, "You can't message yourself")
    other = db.get(User, body.user_id)
    if not other:
        raise HTTPException(404, "User not found")
    key = f"{min(user.id, other.id)}:{max(user.id, other.id)}"
    conv = db.scalars(select(Conversation).where(Conversation.direct_key == key)).first()
    if not conv:
        try:
            conv = Conversation(type="direct", direct_key=key, created_by=user.id)
            db.add(conv)
            db.flush()
            db.add_all([ConversationMember(conversation_id=conv.id, user_id=user.id),
                        ConversationMember(conversation_id=conv.id, user_id=other.id)])
            db.commit()
        except IntegrityError:  # lost a race with a concurrent create; the unique key guarantees one row
            db.rollback()
            conv = db.scalars(select(Conversation).where(Conversation.direct_key == key)).first()
    return chat.get_conversation_for(db, conv.id, user.id)


@router.post("/group", status_code=201)
async def create_group(body: GroupCreateIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ids = {i for i in body.member_ids if i != user.id}
    found = set(db.scalars(select(User.id).where(User.id.in_(ids))))
    if not found:
        raise HTTPException(422, "Add at least one other member")
    conv = Conversation(type="group", name=body.name, description=body.description, avatar_url=body.avatar_url,
                        avatar_color=body.avatar_color or "#3A76F0", created_by=user.id)
    db.add(conv)
    db.flush()
    db.add(ConversationMember(conversation_id=conv.id, user_id=user.id, role="admin"))
    db.add_all([ConversationMember(conversation_id=conv.id, user_id=i) for i in found])
    db.commit()
    await chat.notify_conversation_updated(db, conv.id)
    return chat.get_conversation_for(db, conv.id, user.id)


@router.get("/{conversation_id}")
def get_conversation(conversation_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return chat.get_conversation_for(db, conversation_id, user.id)


@router.patch("/{conversation_id}")
async def update_group(conversation_id: int, body: GroupUpdateIn, user: User = Depends(get_current_user),
                       db: Session = Depends(get_db)):
    conv = db.get(Conversation, conversation_id)
    chat.require_admin(db, conversation_id, user.id)
    if conv.type != "group":
        raise HTTPException(422, "Only groups can be edited")
    for field in ("name", "description", "avatar_url", "avatar_color"):
        val = getattr(body, field)
        if val is not None:
            setattr(conv, field, val.strip() if field == "name" else val)
    db.commit()
    await chat.notify_conversation_updated(db, conversation_id)
    return chat.get_conversation_for(db, conversation_id, user.id)


@router.post("/{conversation_id}/members")
async def add_members(conversation_id: int, body: AddMembersIn, user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    conv = db.get(Conversation, conversation_id)
    chat.require_admin(db, conversation_id, user.id)
    if conv.type != "group":
        raise HTTPException(422, "Cannot add members to a direct chat")
    existing = set(chat.member_ids(db, conversation_id))
    new_ids = set(db.scalars(select(User.id).where(User.id.in_(set(body.user_ids) - existing))))
    for uid in new_ids:
        db.add(ConversationMember(conversation_id=conversation_id, user_id=uid))
    db.commit()
    await chat.notify_conversation_updated(db, conversation_id)
    return chat.get_conversation_for(db, conversation_id, user.id)


@router.delete("/{conversation_id}/members/{user_id}")
async def remove_member(conversation_id: int, user_id: int, user: User = Depends(get_current_user),
                        db: Session = Depends(get_db)):
    """Admins can remove anyone; any member can remove themselves (leave)."""
    conv = db.get(Conversation, conversation_id)
    me = chat.require_member(db, conversation_id, user.id)
    if not conv or conv.type != "group":
        raise HTTPException(422, "Not a group conversation")
    if user_id != user.id and me.role != "admin":
        raise HTTPException(403, "Only group admins can remove members")
    target = chat.get_member(db, conversation_id, user_id)
    if not target:
        raise HTTPException(404, "Member not found")
    db.delete(target)
    db.commit()
    remaining = db.scalars(select(ConversationMember).where(ConversationMember.conversation_id == conversation_id)
                           .order_by(ConversationMember.joined_at, ConversationMember.id)).all()
    if not remaining:
        db.delete(conv)
        db.commit()
    elif not any(m.role == "admin" for m in remaining):  # never leave a group without an admin
        remaining[0].role = "admin"
        db.commit()
    await manager.send_user(user_id, {"type": "conversation.removed", "conversation_id": conversation_id})
    if remaining:
        await chat.notify_conversation_updated(db, conversation_id)
    return {"ok": True}


@router.patch("/{conversation_id}/members/{user_id}")
async def set_role(conversation_id: int, user_id: int, body: RoleIn, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    chat.require_admin(db, conversation_id, user.id)
    target = chat.get_member(db, conversation_id, user_id)
    if not target:
        raise HTTPException(404, "Member not found")
    if target.role == "admin" and body.role == "member":
        admins = db.scalars(select(ConversationMember).where(ConversationMember.conversation_id == conversation_id,
                                                             ConversationMember.role == "admin")).all()
        if len(admins) <= 1:
            raise HTTPException(422, "A group needs at least one admin")
    target.role = body.role
    db.commit()
    await chat.notify_conversation_updated(db, conversation_id)
    return chat.get_conversation_for(db, conversation_id, user.id)


@router.put("/{conversation_id}/disappearing")
async def set_disappearing(conversation_id: int, body: DisappearIn, user: User = Depends(get_current_user),
                           db: Session = Depends(get_db)):
    """Set the disappearing-message timer. Direct chats: either person. Groups: admins only."""
    conv = db.get(Conversation, conversation_id)
    me = chat.require_member(db, conversation_id, user.id)
    if conv.type == "group" and me.role != "admin":
        raise HTTPException(403, "Only group admins can change disappearing messages")
    if conv.disappear_seconds != body.seconds:
        conv.disappear_seconds = body.seconds
        db.commit()
        who = user.display_name
        text = (f"{who} turned off disappearing messages." if body.seconds == 0 else
                f"{who} set messages to disappear {chat.duration_label(body.seconds)} after they are read.")
        notice = chat.create_system_message(db, conversation_id, user, text)
        await chat.notify_conversation_updated(db, conversation_id)
        await chat.push_new_message(db, notice)
    return chat.get_conversation_for(db, conversation_id, user.id)


# ------------------------------------------------------------------ messages

@router.get("/{conversation_id}/messages")
def message_history(conversation_id: int, before_id: int | None = None, limit: int = Query(40, ge=1, le=100),
                    user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    member = chat.require_member(db, conversation_id, user.id)
    stmt = chat.visible_messages_query(conversation_id, member)
    if before_id:
        stmt = stmt.where(Message.id < before_id)
    rows = db.scalars(stmt.order_by(Message.id.desc()).limit(limit).options(*chat.MSG_LOAD)).all()
    return {"messages": [chat.ser_message(m) for m in reversed(rows)], "has_more": len(rows) == limit}


@router.post("/{conversation_id}/messages", status_code=201)
async def send_message(conversation_id: int, body: MessageIn, user: User = Depends(get_current_user),
                       db: Session = Depends(get_db)):
    chat.require_member(db, conversation_id, user.id)
    conv = db.get(Conversation, conversation_id)
    hidden_from = relations.gate_send(db, conv, user)  # message requests + blocking
    msg = chat.create_message(db, conversation_id, user, body.body, body.reply_to_id, body.attachment_id, body.client_id,
                              blocked_for_id=hidden_from)
    await chat.push_new_message(db, msg)
    maybe_trigger_bot(db, conv, user.id, msg.body)
    return chat.ser_message(msg)


@router.post("/{conversation_id}/read")
async def mark_read(conversation_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    chat.require_member(db, conversation_id, user.id)
    rv = relations.request_view(db, db.get(Conversation, conversation_id), user.id)
    if rv and rv["incoming"] and rv["status"] == "pending":
        return {"marked": 0}  # no read receipts to someone whose request is still undecided
    ids = chat.mark_conversation_read(db, conversation_id, user.id)
    started = chat.start_expiry_clocks(db, ids, user.id)
    if started:  # tell everyone in the chat the clocks are now running
        await manager.send_users(chat.member_ids(db, conversation_id),
                                 {"type": "message.expiry", "conversation_id": conversation_id, "items": started})
    await chat.notify_status_changes(db, ids)
    # keep the reader's other devices in sync
    await manager.send_user(user.id, {"type": "conversation.read", "conversation_id": conversation_id})
    return {"marked": len(ids)}
