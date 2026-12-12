"""JWT helpers + FastAPI auth dependencies (authentication middleware for protected routes)."""
import uuid
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import RevokedToken, User

bearer = HTTPBearer(auto_error=False)


class TokenError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code, self.message = code, message


def create_token(subject: str, purpose: str = "access", minutes: float | None = None, **claims) -> str:
    exp = datetime.now(timezone.utc) + timedelta(minutes=minutes if minutes is not None else settings.ACCESS_TOKEN_DAYS * 24 * 60)
    payload = {"sub": subject, "purpose": purpose, "exp": exp, "iat": datetime.now(timezone.utc), "jti": uuid.uuid4().hex, **claims}
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.ALGORITHM)


def decode_token(token: str, purpose: str = "access") -> dict:
    """Return the verified claims or raise TokenError(expired | invalid)."""
    try:
        data = jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.ALGORITHM], options={"require": ["exp", "sub", "jti"]})
    except jwt.ExpiredSignatureError:
        raise TokenError("token_expired", "Your session has expired. Please log in again.")
    except jwt.PyJWTError:
        raise TokenError("invalid_token", "Invalid authentication token.")
    if data.get("purpose") != purpose:
        raise TokenError("invalid_token", "Invalid authentication token.")
    return data


def user_from_token(db: Session, token: str) -> tuple[User | None, dict | None]:
    """Resolve an access token to a user, rejecting revoked / superseded tokens. Raises TokenError."""
    data = decode_token(token)
    if db.get(RevokedToken, data["jti"]):
        raise TokenError("invalid_token", "This session has been logged out.")
    user = db.get(User, int(data["sub"]))
    if not user or data.get("tv", 0) != user.token_version:
        raise TokenError("invalid_token", "Invalid authentication token.")
    return user, data


def get_current_user(creds: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)) -> User:
    if not creds:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated", headers={"WWW-Authenticate": "Bearer"})
    try:
        user, _ = user_from_token(db, creds.credentials)
    except TokenError as e:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, e.message, headers={"WWW-Authenticate": f'Bearer error="{e.code}"'})
    return user
