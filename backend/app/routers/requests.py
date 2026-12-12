"""Message requests (accept / delete / block) and the blocked-users list. Every action is limited to the receiver."""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Message, MessageRequest, User, UserBlock
from ..services import chat, relations
from ..utils.security import get_current_user
from ..websocket import manager

router = APIRouter(tags=["requests"])


def _incoming(db: Session, request_id: int, user: User) -> MessageRequest:
    req = db.get(MessageRequest, request_id)
    if not req or req.receiver_id != user.id or req.status == "dismissed":
        raise HTTPException(404, "Message request not found")  # same answer for "not yours" and "does not exist"
    return req


@router.get("/requests")
def list_requests(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Pending requests addressed to me, newest first, with sender and a preview of what they wrote."""
    reqs = db.scalars(select(MessageRequest).where(MessageRequest.receiver_id == user.id, MessageRequest.status == "pending")
                      .order_by(MessageRequest.updated_at.desc())).all()
    out = []
    for r in reqs:
        member = chat.get_member(db, r.conversation_id, user.id)
        if not member:
            continue
        base = chat.visible_messages_query(r.conversation_id, member).where(Message.is_system.is_(False))
        last = db.scalars(base.order_by(Message.id.desc()).limit(1).options(*chat.MSG_LOAD)).first()
        count = db.scalar(select(func.count()).select_from(base.subquery())) or 0
        sender = db.get(User, r.sender_id)
        preview = ""
        if last:
            att = last.attachments[0] if last.attachments else None
            preview = (last.body or ("📷 Photo" if att and att.content_type.startswith("image/") else "📎 Attachment" if att else ""))[:160]
        out.append({"id": r.id, "conversation_id": r.conversation_id, "created_at": chat.iso(r.created_at),
                    "sender": chat.ser_user(sender), "preview": preview, "message_count": count})
    return out


@router.post("/requests/{request_id}/accept")
async def accept(request_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    req = _incoming(db, request_id, user)
    if req.status != "accepted":
        relations.accept_request(db, req)
        await chat.notify_conversation_updated(db, req.conversation_id)  # both sides: the chat is now two-way
    return chat.get_conversation_for(db, req.conversation_id, user.id)


@router.delete("/requests/{request_id}")
async def delete_request(request_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Dismiss without accepting. The sender is not told, and nothing is auto-accepted."""
    req = _incoming(db, request_id, user)
    if req.status == "accepted":
        raise HTTPException(409, "This request was already accepted")
    relations.dismiss_request(db, req)
    await manager.send_user(user.id, {"type": "conversation.removed", "conversation_id": req.conversation_id})
    return {"ok": True}


@router.post("/requests/{request_id}/block")
async def block_from_request(request_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    req = _incoming(db, request_id, user)
    relations.block_user(db, user.id, req.sender_id)
    relations.dismiss_request(db, db.get(MessageRequest, request_id))
    await manager.send_user(user.id, {"type": "conversation.removed", "conversation_id": req.conversation_id})
    return {"ok": True}


# ------------------------------------------------------------------ blocked users

class BlockIn(BaseModel):
    user_id: int


@router.get("/blocks")
def list_blocks(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.execute(select(UserBlock, User).join(User, User.id == UserBlock.blocked_id)
                      .where(UserBlock.blocker_id == user.id).order_by(UserBlock.created_at.desc())).all()
    return [{"user": chat.ser_user(u), "blocked_at": chat.iso(b.created_at)} for b, u in rows]


@router.post("/blocks", status_code=201)
async def block(body: BlockIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if body.user_id == user.id:
        raise HTTPException(422, "You can't block yourself")
    target = db.get(User, body.user_id)
    if not target:
        raise HTTPException(404, "User not found")
    relations.block_user(db, user.id, target.id)
    # refresh my own open clients so the composer switches to "unblock"
    for cid in db.scalars(select(MessageRequest.conversation_id).where(
            MessageRequest.receiver_id == user.id, MessageRequest.sender_id == target.id, MessageRequest.status == "dismissed")):
        await manager.send_user(user.id, {"type": "conversation.removed", "conversation_id": cid})
    await manager.send_user(user.id, {"type": "blocks.changed"})
    return {"ok": True}


@router.delete("/blocks/{user_id}")
async def unblock(user_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    relations.unblock_user(db, user.id, user_id)  # idempotent
    await manager.send_user(user.id, {"type": "blocks.changed"})
    return {"ok": True}
