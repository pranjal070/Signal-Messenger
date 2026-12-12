"""Status privacy. Enforced on the server at read time, so a change applies to existing statuses at once and an
excluded person can never fetch content or media through the API."""
from datetime import timedelta  # noqa: F401  (kept for callers)

from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..models import Contact, StatusPrivacy, StatusPrivacyEntry, utcnow
from . import relations

MODES = ("contacts", "except", "only", "nobody")


def get_privacy(db: Session, user_id: int) -> dict:
    row = db.get(StatusPrivacy, user_id)
    entries = db.execute(select(StatusPrivacyEntry.kind, StatusPrivacyEntry.target_id).where(
        StatusPrivacyEntry.user_id == user_id)).all()
    mine = relations.contact_ids(db, user_id)  # drop anyone who is no longer a contact
    return {"mode": row.mode if row else "contacts",
            "except_ids": sorted(t for k, t in entries if k == "except" and t in mine),
            "only_ids": sorted(t for k, t in entries if k == "only" and t in mine)}


def set_privacy(db: Session, user_id: int, mode: str, except_ids: list[int], only_ids: list[int]) -> dict:
    if mode not in MODES:
        raise HTTPException(422, "Unknown privacy option")
    exc, only = set(except_ids), set(only_ids)
    mine = relations.contact_ids(db, user_id)
    if (exc | only) - mine:
        raise HTTPException(422, "You can only pick people from your contacts")
    if mode == "only" and not only:
        raise HTTPException(422, "Choose at least one contact to share with")
    row = db.get(StatusPrivacy, user_id)
    if row is None:
        row = StatusPrivacy(user_id=user_id)
        db.add(row)
    row.mode, row.updated_at = mode, utcnow()
    db.execute(delete(StatusPrivacyEntry).where(StatusPrivacyEntry.user_id == user_id))
    db.add_all([StatusPrivacyEntry(user_id=user_id, kind="except", target_id=t) for t in exc])
    db.add_all([StatusPrivacyEntry(user_id=user_id, kind="only", target_id=t) for t in only])
    db.commit()
    return get_privacy(db, user_id)


def visible_author_ids(db: Session, viewer_id: int, author_ids: set[int]) -> set[int]:
    """Which of these authors let `viewer_id` see their status right now."""
    authors = set(author_ids) - {viewer_id}
    if not authors:
        return set()
    authors -= relations.blocked_by(db, viewer_id) | relations.blocked_me(db, viewer_id)
    if not authors:
        return set()
    saved_me = set(db.scalars(select(Contact.owner_id).where(Contact.contact_user_id == viewer_id, Contact.owner_id.in_(authors))))
    related = saved_me | (authors & relations.accepted_partner_ids(db, viewer_id))  # the author counts me as a contact
    if not related:
        return set()
    modes = dict(db.execute(select(StatusPrivacy.user_id, StatusPrivacy.mode).where(StatusPrivacy.user_id.in_(related))).all())
    picked = db.execute(select(StatusPrivacyEntry.user_id, StatusPrivacyEntry.kind).where(
        StatusPrivacyEntry.user_id.in_(related), StatusPrivacyEntry.target_id == viewer_id)).all()
    exc = {u for u, k in picked if k == "except"}
    only = {u for u, k in picked if k == "only"}
    out = set()
    for a in related:
        m = modes.get(a, "contacts")
        if m == "contacts" or (m == "except" and a not in exc) or (m == "only" and a in only):
            out.add(a)
    return out


def can_view(db: Session, viewer_id: int, author_id: int) -> bool:
    return viewer_id == author_id or author_id in visible_author_ids(db, viewer_id, {author_id})
