"""Core chat logic: serialization, membership checks, message creation, receipts, notifications."""
from datetime import datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session, selectinload

from ..models import (Attachment, Conversation, ConversationMember, Message, MessageReaction,
                      MessageReceipt, User, utcnow)
from ..websocket import manager
from . import relations

# ---------------------------------------------------------------- serializers

def iso(dt: datetime | None) -> str | None:
    return dt.isoformat() + "Z" if dt else None


def is_online(user: User) -> bool:
    return user.is_bot or manager.is_online(user.id)


def ser_user(u: User, private: bool = False) -> dict:
    """Public profile. Pass private=True (own account only) to include the email address."""
    return {
        **({"email": u.email, "email_verified": u.email_verified} if private else {}),
        "id": u.id, "username": u.username, "phone": u.phone, "display_name": u.display_name,
        "about": u.about, "avatar_url": u.avatar_url, "avatar_color": u.avatar_color,
        "is_bot": u.is_bot, "is_online": is_online(u), "last_seen": iso(u.last_seen),
    }


def ser_attachment(a: Attachment) -> dict:
    return {"id": a.id, "filename": a.filename, "content_type": a.content_type, "size": a.size,
            "url": f"/uploads/{a.stored_name}"}


def message_status(msg: Message) -> str:
    """Aggregate receipts into sent | delivered | read (group: all recipients must reach the state)."""
    rs = msg.receipts
    if not rs:
        return "sent"
    if all(r.read_at for r in rs):
        return "read"
    if all(r.delivered_at for r in rs):
        return "delivered"
    return "sent"


def ser_message(m: Message) -> dict:
    reply = None
    if m.reply_to is not None:
        r = m.reply_to
        reply = {"id": r.id, "sender_id": r.sender_id, "sender_name": r.sender.display_name,
                 "body": "" if r.is_deleted else r.body[:160], "is_deleted": r.is_deleted,
                 "has_attachment": bool(r.attachments) and not r.is_deleted}
    return {
        "id": m.id, "conversation_id": m.conversation_id, "sender_id": m.sender_id,
        "sender_name": m.sender.display_name, "sender_color": m.sender.avatar_color,
        "sender_avatar_url": m.sender.avatar_url,
        "body": "" if m.is_deleted else m.body, "is_deleted": m.is_deleted, "is_system": m.is_system,
        "expires_at": iso(m.expires_at), "expires_in": m.expires_in, "created_at": iso(m.created_at), "client_id": m.client_id, "reply_to": reply,
        "attachments": [] if m.is_deleted else [ser_attachment(a) for a in m.attachments],
        "reactions": [] if m.is_deleted else [{"user_id": r.user_id, "emoji": r.emoji} for r in m.reactions],
        "status": message_status(m),
    }


MSG_LOAD = (selectinload(Message.receipts), selectinload(Message.reactions), selectinload(Message.attachments),
            selectinload(Message.sender), selectinload(Message.reply_to).selectinload(Message.sender),
            selectinload(Message.reply_to).selectinload(Message.attachments))


def load_message(db: Session, message_id: int) -> Message | None:
    return db.scalars(select(Message).where(Message.id == message_id).options(*MSG_LOAD)).first()


# ---------------------------------------------------------------- membership

def get_member(db: Session, conversation_id: int, user_id: int) -> ConversationMember | None:
    return db.scalars(select(ConversationMember).where(
        ConversationMember.conversation_id == conversation_id,
        ConversationMember.user_id == user_id)).first()


def require_member(db: Session, conversation_id: int, user_id: int) -> ConversationMember:
    m = get_member(db, conversation_id, user_id)
    if not m or relations.is_hidden_from(db, conversation_id, user_id):  # a deleted request is gone for the receiver
        raise HTTPException(404, "Conversation not found")
    return m


def require_admin(db: Session, conversation_id: int, user_id: int) -> ConversationMember:
    m = require_member(db, conversation_id, user_id)
    if m.role != "admin":
        raise HTTPException(403, "Only group admins can do that")
    return m


def member_ids(db: Session, conversation_id: int) -> list[int]:
    return list(db.scalars(select(ConversationMember.user_id).where(ConversationMember.conversation_id == conversation_id)))


def visible_messages_query(conversation_id: int, member: ConversationMember):
    # members only see messages sent after they joined
    return select(Message).where(Message.conversation_id == conversation_id,
                                  Message.created_at >= member.joined_at,
                                  or_(Message.expires_at.is_(None), Message.expires_at > utcnow()),
                                  or_(Message.blocked_for_id.is_(None), Message.blocked_for_id != member.user_id))


def unread_count(db: Session, conversation_id: int, user_id: int) -> int:
    return db.scalar(
        select(func.count(MessageReceipt.id)).join(Message, Message.id == MessageReceipt.message_id)
        .where(MessageReceipt.user_id == user_id, MessageReceipt.read_at.is_(None),
               Message.conversation_id == conversation_id, Message.is_deleted.is_(False),
               or_(Message.expires_at.is_(None), Message.expires_at > utcnow()))) or 0


def ser_conversation(db: Session, conv: Conversation, viewer_id: int) -> dict:
    me = next((m for m in conv.members if m.user_id == viewer_id), None)
    if me is None:
        raise HTTPException(404, "Conversation not found")
    last = db.scalars(visible_messages_query(conv.id, me).order_by(Message.id.desc()).limit(1).options(*MSG_LOAD)).first()
    return {
        "id": conv.id, "type": conv.type, "name": conv.name, "description": conv.description,
        "avatar_url": conv.avatar_url, "avatar_color": conv.avatar_color, "created_by": conv.created_by,
        "created_at": iso(conv.created_at), "my_role": me.role, "disappear_seconds": conv.disappear_seconds,
        "members": [{"user": ser_user(m.user), "role": m.role, "joined_at": iso(m.joined_at)} for m in conv.members],
        "last_message": ser_message(last) if last else None,
        "unread_count": unread_count(db, conv.id, viewer_id),
        "request": relations.request_view(db, conv, viewer_id),
        "blocked_by_me": bool(conv.type == "direct" and (oid := relations.direct_other_id(db, conv, viewer_id))
                              and relations.is_blocked(db, viewer_id, oid)),
    }


def load_conversation(db: Session, conversation_id: int) -> Conversation | None:
    return db.scalars(select(Conversation).where(Conversation.id == conversation_id).options(
        selectinload(Conversation.members).selectinload(ConversationMember.user))).first()


def get_conversation_for(db: Session, conversation_id: int, user_id: int) -> dict:
    require_member(db, conversation_id, user_id)
    conv = load_conversation(db, conversation_id)
    return ser_conversation(db, conv, user_id)


# ---------------------------------------------------------------- messages

def create_message(db: Session, conv_id: int, sender: User, body: str, reply_to_id: int | None = None,
                   attachment_id: int | None = None, client_id: str | None = None,
                   created_at: datetime | None = None, blocked_for_id: int | None = None) -> Message:
    body = (body or "").strip()
    if not body and not attachment_id:
        raise HTTPException(422, "Message cannot be empty")
    if reply_to_id:
        parent = db.get(Message, reply_to_id)
        if not parent or parent.conversation_id != conv_id:
            raise HTTPException(422, "Reply target not found in this conversation")
    att = None
    if attachment_id:
        att = db.get(Attachment, attachment_id)
        if not att or att.uploader_id != sender.id or att.message_id is not None:
            raise HTTPException(422, "Invalid attachment")
    now = created_at or utcnow()
    conv = db.get(Conversation, conv_id)
    ttl = conv.disappear_seconds if conv else 0
    msg = Message(conversation_id=conv_id, sender_id=sender.id, body=body, reply_to_id=reply_to_id,
                  client_id=client_id, created_at=now, expires_in=ttl or None,
                  blocked_for_id=blocked_for_id)
    db.add(msg)
    db.flush()
    if att:
        att.message_id = msg.id
    recipients = db.scalars(select(User).join(ConversationMember, ConversationMember.user_id == User.id).where(
        ConversationMember.conversation_id == conv_id, User.id != sender.id)).all()
    for r in recipients:
        if r.id == blocked_for_id:
            continue  # the blocker gets no receipt: the message never counts as unread for them
        # receipts exist per recipient; online users (or bots) are marked delivered immediately
        db.add(MessageReceipt(message_id=msg.id, user_id=r.id, delivered_at=now if is_online(r) else None))
    db.commit()
    return load_message(db, msg.id)


async def push_new_message(db: Session, msg: Message) -> None:
    payload = {"type": "message.new", "message": ser_message(msg)}
    await manager.send_users([i for i in member_ids(db, msg.conversation_id) if i != msg.blocked_for_id], payload)


def start_expiry_clocks(db: Session, message_ids: list[int], reader_id: int) -> list[dict]:
    """Signal-style: a disappearing message's timer starts when someone other than its sender reads it."""
    if not message_ids:
        return []
    now = utcnow()
    out = []
    for m in db.scalars(select(Message).where(Message.id.in_(message_ids), Message.expires_in.is_not(None),
                                              Message.expires_at.is_(None), Message.sender_id != reader_id)):
        m.expires_at = now + timedelta(seconds=m.expires_in)
        out.append({"id": m.id, "expires_at": iso(m.expires_at)})
    if out:
        db.commit()
    return out


def mark_conversation_read(db: Session, conv_id: int, user_id: int) -> list[int]:
    ids = list(db.scalars(
        select(MessageReceipt.message_id).join(Message, Message.id == MessageReceipt.message_id)
        .where(MessageReceipt.user_id == user_id, MessageReceipt.read_at.is_(None),
               Message.conversation_id == conv_id)))
    if ids:
        now = utcnow()
        db.execute(update(MessageReceipt).where(MessageReceipt.user_id == user_id, MessageReceipt.message_id.in_(ids))
                   .values(read_at=now))
        db.execute(update(MessageReceipt).where(MessageReceipt.user_id == user_id, MessageReceipt.message_id.in_(ids),
                                                MessageReceipt.delivered_at.is_(None)).values(delivered_at=now))
        db.commit()
    return ids


def mark_pending_delivered(db: Session, user_id: int) -> list[int]:
    ids = list(db.scalars(select(MessageReceipt.message_id).where(
        MessageReceipt.user_id == user_id, MessageReceipt.delivered_at.is_(None))))
    if ids:
        db.execute(update(MessageReceipt).where(MessageReceipt.user_id == user_id, MessageReceipt.message_id.in_(ids),
                                                MessageReceipt.delivered_at.is_(None)).values(delivered_at=utcnow()))
        db.commit()
    return ids


async def notify_status_changes(db: Session, message_ids: list[int]) -> None:
    """Tell each message's sender the new aggregated status (sent/delivered/read)."""
    if not message_ids:
        return
    msgs = db.scalars(select(Message).where(Message.id.in_(message_ids)).options(selectinload(Message.receipts))).all()
    grouped: dict[tuple[int, int], list[dict]] = {}
    for m in msgs:
        grouped.setdefault((m.sender_id, m.conversation_id), []).append({"message_id": m.id, "status": message_status(m)})
    for (sender_id, conv_id), updates in grouped.items():
        await manager.send_user(sender_id, {"type": "message.status", "conversation_id": conv_id, "updates": updates})


def reactions_payload(db: Session, message_id: int) -> list[dict]:
    rows = db.scalars(select(MessageReaction).where(MessageReaction.message_id == message_id)).all()
    return [{"user_id": r.user_id, "emoji": r.emoji} for r in rows]


async def notify_conversation_updated(db: Session, conv_id: int, extra_ids: list[int] | None = None) -> None:
    ids = set(member_ids(db, conv_id)) | set(extra_ids or [])
    await manager.send_users(ids, {"type": "conversation.updated", "conversation_id": conv_id})


# ---------------------------------------------------------------- disappearing messages

DISAPPEAR_CHOICES = (0, 30, 300, 3600, 86400, 604800)  # off, 30 s, 5 min, 1 h, 1 day, 1 week


def duration_label(seconds: int) -> str:
    for size, unit in ((604800, "week"), (86400, "day"), (3600, "hour"), (60, "minute"), (1, "second")):
        if seconds >= size and seconds % size == 0:
            n = seconds // size
            return f"{n} {unit}{'' if n == 1 else 's'}"
    return f"{seconds} seconds"


def create_system_message(db: Session, conv_id: int, actor: User, text: str) -> Message:
    """A centred notice in the chat (no receipts, no unread count, never expires)."""
    msg = Message(conversation_id=conv_id, sender_id=actor.id, body=text, is_system=True)
    db.add(msg)
    db.commit()
    return load_message(db, msg.id)
