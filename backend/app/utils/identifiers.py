"""Look users up by email, username or phone (used when adding contacts)."""
import re

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import User

EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-']+@[A-Za-z0-9\-]+(\.[A-Za-z0-9\-]+)+$")
PHONE_RE = re.compile(r"^\+?[\d\s\-()]{7,20}$")
USER_RE = re.compile(r"^[a-z0-9_]{3,32}$")


def normalize_email(raw: str) -> str:
    e = raw.strip().lower()
    if len(e) > 254 or not EMAIL_RE.match(e):
        raise ValueError("Enter a valid email address")
    return e


def find_user(db: Session, identifier: str) -> User | None:
    raw = identifier.strip()
    if "@" in raw and EMAIL_RE.match(raw):
        return db.scalars(select(User).where(User.email == raw.lower())).first()
    if PHONE_RE.match(raw):
        digits = re.sub(r"\D", "", raw)
        return db.scalars(select(User).where(User.phone == "+" + digits)).first()
    low = raw.lstrip("@").lower()
    if not USER_RE.match(low):
        raise HTTPException(422, "Enter an email address or a username (3-32 letters, numbers, _)")
    return db.scalars(select(User).where(User.username == low)).first()
