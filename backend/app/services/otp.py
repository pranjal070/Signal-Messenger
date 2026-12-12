"""One-time-password lifecycle: generate, store hashed, rate-limit, verify, invalidate."""
import hashlib
import hmac
import math
import secrets
from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..config import settings
from ..models import EmailOTP, utcnow

WINDOW = timedelta(minutes=15)


def _hash(email: str, purpose: str, code: str) -> str:
    # keyed hash: a leaked DB row alone can't be brute-forced offline without JWT_SECRET
    return hmac.new(settings.JWT_SECRET.encode(), f"{email}|{purpose}|{code}".encode(), hashlib.sha256).hexdigest()


def generate_code() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"  # CSPRNG, uniformly 000000–999999


def issue(db: Session, email: str, purpose: str) -> str:
    """Create/replace the active OTP for (email, purpose). Enforces resend cooldown and a send cap."""
    now = utcnow()
    row = db.scalars(select(EmailOTP).where(EmailOTP.email == email, EmailOTP.purpose == purpose)).first()
    if row:
        wait = settings.OTP_RESEND_COOLDOWN - (now - row.last_sent_at).total_seconds()
        if wait > 0:
            secs = math.ceil(wait)
            raise HTTPException(429, f"Please wait {secs}s before requesting a new code.", headers={"Retry-After": str(secs)})
        if now - row.window_start > WINDOW:
            row.window_start, row.send_count = now, 0
        if row.send_count >= settings.OTP_MAX_SENDS:
            raise HTTPException(429, "Too many codes requested. Please try again in a few minutes.", headers={"Retry-After": "300"})
    else:
        row = EmailOTP(email=email, purpose=purpose, window_start=now, send_count=0)
        db.add(row)
    code = generate_code()
    row.code_hash = _hash(email, purpose, code)
    row.expires_at = now + timedelta(minutes=settings.OTP_TTL_MINUTES)
    row.attempts = 0
    row.last_sent_at = now
    row.send_count += 1
    db.commit()
    return code


def discard(db: Session, email: str, purpose: str) -> None:
    db.execute(delete(EmailOTP).where(EmailOTP.email == email, EmailOTP.purpose == purpose))
    db.commit()


def verify(db: Session, email: str, purpose: str, code: str) -> None:
    """Raise HTTPException unless `code` is the live OTP. A successful check consumes (deletes) it."""
    now = utcnow()
    row = db.scalars(select(EmailOTP).where(EmailOTP.email == email, EmailOTP.purpose == purpose)).first()
    if not row:
        raise HTTPException(400, "That code is invalid or has expired. Request a new one.")
    if now > row.expires_at:
        discard(db, email, purpose)
        raise HTTPException(400, "That code has expired. Request a new one.")
    if row.attempts >= settings.OTP_MAX_ATTEMPTS:
        discard(db, email, purpose)
        raise HTTPException(429, "Too many incorrect attempts. Request a new code.")
    if not hmac.compare_digest(row.code_hash, _hash(email, purpose, code)):
        row.attempts += 1
        left = settings.OTP_MAX_ATTEMPTS - row.attempts
        if left <= 0:
            db.delete(row)
            db.commit()
            raise HTTPException(429, "Too many incorrect attempts. Request a new code.")
        db.commit()
        raise HTTPException(400, f"Incorrect code. {left} attempt{'s' if left != 1 else ''} left.")
    db.delete(row)  # single use
    db.commit()


def purge_expired(db: Session) -> None:
    db.execute(delete(EmailOTP).where(EmailOTP.expires_at < utcnow()))
    db.commit()
