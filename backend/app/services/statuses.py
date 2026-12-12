"""Housekeeping for status updates: remove expired rows (24 h) together with their private media files."""
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..config import settings
from ..models import Status, utcnow


def remove_media(name: str | None) -> None:
    if not name:
        return
    try:
        (settings.STATUS_MEDIA_DIR / name).unlink(missing_ok=True)
    except OSError:
        pass  # never let a stuck file block cleanup


def purge_expired_statuses(db: Session) -> int:
    rows = db.execute(select(Status.id, Status.media_name).where(Status.expires_at <= utcnow())).all()
    if not rows:
        return 0
    for _, name in rows:
        remove_media(name)
    db.execute(delete(Status).where(Status.id.in_([r[0] for r in rows])))  # FK cascade removes the view records
    db.commit()
    return len(rows)
