"""Who may contact whom: message requests, blocking, and the 'contacts' relation used by status privacy.

Design
- A direct conversation that has NO message_requests row is a normal chat (everything created before this feature,
  chats with the bot, and chats with someone who already saved you as a contact).
- The first message from A to B in a brand-new direct chat creates a request row (status 'pending').
  B accepts -> 'accepted' (two-way). B deletes -> 'dismissed'. B blocks -> a user_blocks row + 'dismissed'.
- Blocking is silent: the blocked person's messages are still stored for them (so nothing looks different)
  but are flagged blocked_for_id=<blocker> and never shown, counted, delivered or pushed to the blocker.
"""
from fastapi import HTTPException
from sqlalchemy import exists, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..models import (Contact, Conversation, ConversationMember, Message, MessageRequest, User, UserBlock, utcnow)

PENDING_MESSAGE_CAP = 5  # an unanswered request may carry at most this many messages (anti-spam)


# ------------------------------------------------------------------ blocks

def blocked_by(db: Session, user_id: int) -> set[int]:
    """Users that `user_id` has blocked."""
    return set(db.scalars(select(UserBlock.blocked_id).where(UserBlock.blocker_id == user_id)))


def blocked_me(db: Session, user_id: int) -> set[int]:
    """Users who have blocked `user_id` (never exposed to the API)."""
    return set(db.scalars(select(UserBlock.blocker_id).where(UserBlock.blocked_id == user_id)))


def is_blocked(db: Session, blocker_id: int, blocked_id: int) -> bool:
    return bool(db.scalar(select(exists().where(UserBlock.blocker_id == blocker_id, UserBlock.blocked_id == blocked_id))))


def block_user(db: Session, blocker_id: int, blocked_id: int) -> None:
    """Idempotent and safe under concurrent calls (the unique pair rejects a duplicate)."""
    if is_blocked(db, blocker_id, blocked_id):
        return
    db.add(UserBlock(blocker_id=blocker_id, blocked_id=blocked_id))
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        return
    # an undecided request from this person is closed (the sender is never told)
    for req in db.scalars(select(MessageRequest).where(
            MessageRequest.sender_id == blocked_id, MessageRequest.receiver_id == blocker_id,
            MessageRequest.status == "pending")):
        req.status, req.updated_at = "dismissed", utcnow()
    db.commit()


def unblock_user(db: Session, blocker_id: int, blocked_id: int) -> bool:
    row = db.scalars(select(UserBlock).where(UserBlock.blocker_id == blocker_id, UserBlock.blocked_id == blocked_id)).first()
    if not row:
        return False
    db.delete(row)
    db.commit()
    return True


# ------------------------------------------------------------------ requests

def get_request(db: Session, conversation_id: int) -> MessageRequest | None:
    return db.scalars(select(MessageRequest).where(MessageRequest.conversation_id == conversation_id)).first()


def direct_other_id(db: Session, conv: Conversation, user_id: int) -> int | None:
    if conv.type != "direct":
        return None
    return db.scalars(select(ConversationMember.user_id).where(
        ConversationMember.conversation_id == conv.id, ConversationMember.user_id != user_id)).first()


def request_view(db: Session, conv: Conversation, viewer_id: int) -> dict | None:
    """What the viewer is allowed to know about the request state of a direct chat (None = normal chat).
    The requester is never told that their request was deleted or that they were blocked."""
    if conv.type != "direct":
        return None
    req = get_request(db, conv.id)
    if req is None or req.status == "accepted":
        return None
    if req.receiver_id == viewer_id:
        return {"id": req.id, "status": req.status, "incoming": True, "sender_id": req.sender_id}
    return {"id": req.id, "status": "pending", "incoming": False, "sender_id": req.sender_id}


def is_hidden_from(db: Session, conversation_id: int, viewer_id: int) -> bool:
    """A dismissed request disappears from the receiver's side completely."""
    req = get_request(db, conversation_id)
    return bool(req and req.status == "dismissed" and req.receiver_id == viewer_id)


def _open_request(db: Session, conv: Conversation, sender_id: int, receiver_id: int, dismissed: bool) -> None:
    db.add(MessageRequest(conversation_id=conv.id, sender_id=sender_id, receiver_id=receiver_id,
                          status="dismissed" if dismissed else "pending"))
    try:
        db.commit()
    except IntegrityError:  # a concurrent first message already created it: the unique key keeps it to one row
        db.rollback()


def gate_send(db: Session, conv: Conversation, sender: User) -> int | None:
    """Authorise one outgoing message in `conv`. Raises 403 when it must not be sent; otherwise returns
    the user id the message must be hidden from (the recipient who blocked the sender) or None."""
    other_id = direct_other_id(db, conv, sender.id)
    if other_id is None:
        return None  # groups are not gated
    other = db.get(User, other_id)
    if other is None or other.is_bot:
        return None
    if is_blocked(db, sender.id, other.id):
        raise HTTPException(403, "You blocked this person. Unblock them to send a message.")
    hidden = other.id if is_blocked(db, other.id, sender.id) else None

    req = get_request(db, conv.id)
    if req is None:
        has_history = db.scalar(select(exists().where(Message.conversation_id == conv.id, Message.is_system.is_(False))))
        saved_me = db.scalar(select(exists().where(Contact.owner_id == other.id, Contact.contact_user_id == sender.id)))
        if not has_history and not saved_me:
            _open_request(db, conv, sender.id, other.id, dismissed=hidden is not None)
        return hidden
    if req.status == "accepted":
        return hidden
    if sender.id == req.receiver_id:
        if req.status == "pending":
            raise HTTPException(403, "Accept the message request before replying.")
        req.status, req.updated_at = "accepted", utcnow()  # they chose to write first: that is acceptance
        db.commit()
        return hidden
    # the original requester keeps writing
    if hidden is not None:
        return hidden  # silently dropped; the blocker's request stays dismissed
    if req.status == "dismissed":
        req.status, req.updated_at = "pending", utcnow()  # a new request (deleting is not a permanent ban; blocking is)
        db.commit()
    n = db.scalar(select(func.count(Message.id)).where(
        Message.conversation_id == conv.id, Message.sender_id == sender.id, Message.created_at >= req.updated_at))
    if n >= PENDING_MESSAGE_CAP:
        raise HTTPException(403, f"Waiting for {other.display_name} to accept your message request.")
    return None


def accept_request(db: Session, req: MessageRequest) -> None:
    req.status, req.updated_at = "accepted", utcnow()
    db.commit()


def dismiss_request(db: Session, req: MessageRequest) -> None:
    req.status, req.updated_at = "dismissed", utcnow()
    db.commit()


# ------------------------------------------------------------------ contacts

def accepted_partner_ids(db: Session, user_id: int) -> set[int]:
    """People I have a real two-way direct chat with: accepted requests plus chats from before requests existed."""
    conv_ids = list(db.scalars(select(Conversation.id).join(ConversationMember, ConversationMember.conversation_id == Conversation.id)
                               .where(ConversationMember.user_id == user_id, Conversation.type == "direct")))
    if not conv_ids:
        return set()
    other = dict(db.execute(select(ConversationMember.conversation_id, ConversationMember.user_id).where(
        ConversationMember.conversation_id.in_(conv_ids), ConversationMember.user_id != user_id)).all())
    status = dict(db.execute(select(MessageRequest.conversation_id, MessageRequest.status).where(
        MessageRequest.conversation_id.in_(conv_ids))).all())
    legacy = [c for c in conv_ids if c not in status]
    talked = set(db.scalars(select(Message.conversation_id).where(
        Message.conversation_id.in_(legacy or [0]), Message.is_system.is_(False)).distinct()))
    out = set()
    for cid, uid in other.items():
        if status.get(cid) == "accepted" or (cid not in status and cid in talked):
            out.add(uid)
    return out


def contact_ids(db: Session, user_id: int) -> set[int]:
    """'My contacts' for status privacy: people I saved + people I have an accepted chat with.
    Blocked people (either direction), bots and myself never count."""
    saved = set(db.scalars(select(Contact.contact_user_id).where(Contact.owner_id == user_id)))
    ids = (saved | accepted_partner_ids(db, user_id)) - {user_id}
    ids -= blocked_by(db, user_id) | blocked_me(db, user_id)
    if not ids:
        return set()
    return set(db.scalars(select(User.id).where(User.id.in_(ids), User.is_bot.is_(False))))
