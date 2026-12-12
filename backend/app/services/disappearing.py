"""Disappearing messages: a background sweeper permanently removes expired messages (and their uploaded files)
and tells every member's open clients so the bubbles vanish live. Reads also filter on expires_at, so an expired
message is never returned even in the seconds before the sweeper runs."""
import asyncio

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..config import settings
from ..database import SessionLocal
from ..models import Attachment, Message, utcnow
from ..websocket import manager
from . import chat
from .statuses import purge_expired_statuses

SWEEP_INTERVAL = 5  # seconds


def purge_expired(db: Session) -> dict[int, list[int]]:
    """Delete every expired message. Returns {conversation_id: [message_id, ...]}."""
    rows = db.execute(select(Message.id, Message.conversation_id).where(
        Message.expires_at.is_not(None), Message.expires_at <= utcnow())).all()
    if not rows:
        return {}
    ids = [r[0] for r in rows]
    for stored in db.scalars(select(Attachment.stored_name).where(Attachment.message_id.in_(ids))):
        try:
            (settings.UPLOAD_DIR / stored).unlink(missing_ok=True)
        except OSError:
            pass  # a file we cannot remove must not stop the sweep
    db.execute(delete(Message).where(Message.id.in_(ids)))  # FK cascade removes receipts, reactions, attachment rows
    db.commit()
    out: dict[int, list[int]] = {}
    for mid, cid in rows:
        out.setdefault(cid, []).append(mid)
    return out


async def sweep_once() -> int:
    with SessionLocal() as db:
        purge_expired_statuses(db)  # 24-hour statuses + their private media
        gone = purge_expired(db)
        for cid, mids in gone.items():
            await manager.send_users(chat.member_ids(db, cid),
                                     {"type": "message.expired", "conversation_id": cid, "message_ids": mids})
    return sum(len(v) for v in gone.values())


async def sweeper_loop() -> None:
    while True:
        try:
            await sweep_once()
        except asyncio.CancelledError:
            raise
        except Exception:
            pass  # keep sweeping; reads are filtered by expires_at anyway
        await asyncio.sleep(SWEEP_INTERVAL)
