"""Per-message actions: delete (for everyone) and reactions."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Conversation, Message, MessageReaction, User
from ..schemas import ReactionIn
from ..services import chat, relations
from ..utils.security import get_current_user
from ..websocket import manager

router = APIRouter(prefix="/messages", tags=["messages"])


def _get_message(db: Session, message_id: int, user: User) -> Message:
    msg = db.get(Message, message_id)
    if not msg:
        raise HTTPException(404, "Message not found")
    chat.require_member(db, msg.conversation_id, user.id)
    return msg


@router.delete("/{message_id}")
async def delete_message(message_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    msg = _get_message(db, message_id, user)
    if msg.sender_id != user.id:
        raise HTTPException(403, "You can only delete your own messages")
    msg.is_deleted = True
    msg.body = ""
    db.commit()
    await manager.send_users(chat.member_ids(db, msg.conversation_id),
                             {"type": "message.deleted", "conversation_id": msg.conversation_id, "message_id": msg.id})
    return {"ok": True, "message_id": msg.id}


@router.put("/{message_id}/reaction")
async def set_reaction(message_id: int, body: ReactionIn, user: User = Depends(get_current_user),
                       db: Session = Depends(get_db)):
    """One reaction per user per message. Sending the same emoji again removes it."""
    msg = _get_message(db, message_id, user)
    if msg.is_deleted:
        raise HTTPException(422, "Cannot react to a deleted message")
    conv = db.get(Conversation, msg.conversation_id)
    other = relations.direct_other_id(db, conv, user.id)
    if other and relations.is_blocked(db, other, user.id):  # silently ignored for someone who is blocked
        return {"message_id": message_id, "reactions": chat.reactions_payload(db, message_id)}
    if other and relations.is_blocked(db, user.id, other):
        raise HTTPException(403, "You blocked this person. Unblock them to react.")
    existing = db.scalars(select(MessageReaction).where(
        MessageReaction.message_id == message_id, MessageReaction.user_id == user.id)).first()
    if existing and existing.emoji == body.emoji:
        db.delete(existing)
    elif existing:
        existing.emoji = body.emoji
    else:
        db.add(MessageReaction(message_id=message_id, user_id=user.id, emoji=body.emoji))
    db.commit()
    reactions = chat.reactions_payload(db, message_id)
    await manager.send_users(chat.member_ids(db, msg.conversation_id), {
        "type": "message.reaction", "conversation_id": msg.conversation_id, "message_id": message_id, "reactions": reactions})
    return {"message_id": message_id, "reactions": reactions}


@router.delete("/{message_id}/reaction")
async def remove_reaction(message_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    msg = _get_message(db, message_id, user)
    existing = db.scalars(select(MessageReaction).where(
        MessageReaction.message_id == message_id, MessageReaction.user_id == user.id)).first()
    if existing:
        db.delete(existing)
        db.commit()
    reactions = chat.reactions_payload(db, message_id)
    await manager.send_users(chat.member_ids(db, msg.conversation_id), {
        "type": "message.reaction", "conversation_id": msg.conversation_id, "message_id": message_id, "reactions": reactions})
    return {"message_id": message_id, "reactions": reactions}
