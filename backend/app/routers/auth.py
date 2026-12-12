"""Authentication: email OTP verification, password login, forgot/reset password, JWT, logout."""
import random
import re
import threading
import time
from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import Contact, Conversation, ConversationMember, RevokedToken, User, utcnow
from ..schemas import EmailIn, LoginIn, RegisterIn, ResendIn, ResetPasswordIn, VerifyOTPIn
from ..services import chat, mailer, otp
from ..services.bot import BOT_USERNAME
from ..utils.passwords import DUMMY_HASH, hash_password, verify_password
from ..utils.security import TokenError, bearer, create_token, decode_token, get_current_user, user_from_token

router = APIRouter(prefix="/auth", tags=["auth"])

# ---- login brute-force protection (per email, in memory): 5 failures => 15 minute lock
_fails: dict[str, tuple[int, float]] = {}
_lock = threading.Lock()
MAX_FAILS, LOCK_SECONDS = 5, 15 * 60


def _check_lock(email: str) -> None:
    with _lock:
        n, first = _fails.get(email, (0, 0.0))
        if n >= MAX_FAILS:
            left = LOCK_SECONDS - (time.time() - first)
            if left > 0:
                raise HTTPException(429, f"Too many failed attempts. Try again in {int(left // 60) + 1} minute(s).",
                                    headers={"Retry-After": str(int(left))})
            _fails.pop(email, None)


def _record_fail(email: str) -> None:
    with _lock:
        n, first = _fails.get(email, (0, time.time()))
        _fails[email] = (n + 1, first if n else time.time())


def _auth_response(user: User) -> dict:
    return {"access_token": create_token(str(user.id), tv=user.token_version), "token_type": "bearer",
            "expires_in": int(settings.ACCESS_TOKEN_DAYS * 86400), "user": chat.ser_user(user, private=True)}


def _find_by_email(db: Session, email: str) -> User | None:
    return db.scalars(select(User).where(User.email == email)).first()


def _send_code(db: Session, email: str, purpose: str) -> dict:
    code = otp.issue(db, email, purpose)
    try:
        mailer.send_otp_email(email, code, purpose)  # delivered to exactly the address entered
    except HTTPException:
        otp.discard(db, email, purpose)  # don't make the user wait out a cooldown for an email that never left
        raise
    return {"message": "Verification code sent", "email": email, "expires_in": settings.OTP_TTL_MINUTES * 60,
            "resend_in": settings.OTP_RESEND_COOLDOWN}


# ------------------------------------------------------------------ registration

@router.post("/register/request-otp")
def register_request_otp(body: EmailIn, db: Session = Depends(get_db)):
    if _find_by_email(db, body.email):
        raise HTTPException(409, "An account with this email already exists. Please log in instead.")
    return _send_code(db, body.email, "register")


@router.post("/register/verify-otp")
def register_verify_otp(body: VerifyOTPIn, db: Session = Depends(get_db)):
    otp.verify(db, body.email, "register", body.otp)
    return {"signup_token": create_token(body.email, purpose="signup", minutes=20)}


def _unique_username(db: Session, base: str) -> str:
    slug = re.sub(r"[^a-z0-9_]", "", base.lower().replace(" ", "_"))[:24] or "user"
    slug = slug.ljust(3, "_")
    while True:
        cand = f"{slug}{random.randint(100, 9999)}"
        if not db.scalars(select(User).where(User.username == cand)).first():
            return cand


@router.post("/register", status_code=201)
def register(body: RegisterIn, background: BackgroundTasks, db: Session = Depends(get_db)):
    try:
        email = decode_token(body.signup_token, purpose="signup")["sub"]
    except TokenError:
        raise HTTPException(401, "Email verification expired. Please start again.")
    if _find_by_email(db, email):
        raise HTTPException(409, "An account with this email already exists.")
    username = body.username or _unique_username(db, body.display_name)
    if db.scalars(select(User).where(User.username == username)).first():
        raise HTTPException(409, "That username is taken")
    user = User(email=email, email_verified=True, password_hash=hash_password(body.password), username=username,
                display_name=body.display_name, avatar_url=body.avatar_url, avatar_color=body.avatar_color or "#3A76F0")
    db.add(user)
    db.commit()
    _welcome(db, user)
    # Only reached after the user row is committed. Runs after the response is sent, so a slow or failing
    # SMTP server can neither delay nor break an otherwise successful registration.
    background.add_task(mailer.notify_admin_new_user, user.display_name, user.email, user.created_at)
    return _auth_response(user)


# ------------------------------------------------------------------ login / logout

@router.post("/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    _check_lock(body.email)
    user = _find_by_email(db, body.email)
    ok = verify_password(body.password, user.password_hash if user else DUMMY_HASH)  # constant-ish time
    if not user or not ok:
        _record_fail(body.email)
        raise HTTPException(401, "Invalid email or password")
    with _lock:
        _fails.pop(body.email, None)
    return _auth_response(user)


@router.post("/logout")
def logout(creds: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)):
    """Revoke the presented token so it can't be reused even before it expires."""
    if creds:
        try:
            _, claims = user_from_token(db, creds.credentials)
            db.merge(RevokedToken(jti=claims["jti"], expires_at=datetime.fromtimestamp(claims["exp"], timezone.utc).replace(tzinfo=None)))
            db.commit()
        except TokenError:
            pass  # already invalid/expired — nothing to revoke
    return {"ok": True}


# ------------------------------------------------------------------ forgot / reset password

GENERIC = {"message": "If an account exists for that email, a verification code has been sent.",
           "expires_in": settings.OTP_TTL_MINUTES * 60, "resend_in": settings.OTP_RESEND_COOLDOWN}


@router.post("/forgot-password")
def forgot_password(body: EmailIn, db: Session = Depends(get_db)):
    """Always responds the same way so the endpoint can't be used to discover which emails are registered."""
    if _find_by_email(db, body.email):
        _send_code(db, body.email, "reset")
    return {**GENERIC, "email": body.email}


@router.post("/forgot-password/verify-otp")
def forgot_verify(body: VerifyOTPIn, db: Session = Depends(get_db)):
    otp.verify(db, body.email, "reset", body.otp)
    user = _find_by_email(db, body.email)
    if not user:
        raise HTTPException(400, "That code is invalid or has expired. Request a new one.")
    return {"reset_token": create_token(str(user.id), purpose="reset", minutes=10, tv=user.token_version)}


@router.post("/reset-password")
def reset_password(body: ResetPasswordIn, db: Session = Depends(get_db)):
    try:
        claims = decode_token(body.reset_token, purpose="reset")
    except TokenError:
        raise HTTPException(401, "Password reset expired. Please start again.")
    user = db.get(User, int(claims["sub"]))
    if not user or claims.get("tv", 0) != user.token_version:  # reset tokens are single-use
        raise HTTPException(401, "Password reset expired. Please start again.")
    user.password_hash = hash_password(body.new_password)
    user.token_version += 1  # signs the account out everywhere
    db.commit()
    with _lock:
        _fails.pop(user.email or "", None)
    return {"ok": True, "message": "Password updated. Please log in."}


# ------------------------------------------------------------------ resend

@router.post("/resend-otp")
def resend_otp(body: ResendIn, db: Session = Depends(get_db)):
    """Resend a code (subject to the cooldown and send cap enforced in the OTP service)."""
    exists = _find_by_email(db, body.email) is not None
    if body.purpose == "register":
        if exists:
            raise HTTPException(409, "An account with this email already exists. Please log in instead.")
        return _send_code(db, body.email, "register")
    if exists:
        return {**_send_code(db, body.email, "reset")}
    return {**GENERIC, "email": body.email}


def _welcome(db: Session, user: User) -> None:
    """Give each new user a chat with the demo bot so the app is never empty."""
    bot = db.scalars(select(User).where(User.username == BOT_USERNAME)).first()
    if not bot:
        return
    db.add(Contact(owner_id=user.id, contact_user_id=bot.id))
    conv = Conversation(type="direct", direct_key=f"{min(user.id, bot.id)}:{max(user.id, bot.id)}", created_by=bot.id)
    db.add(conv)
    db.flush()
    db.add_all([ConversationMember(conversation_id=conv.id, user_id=user.id), ConversationMember(conversation_id=conv.id, user_id=bot.id)])
    db.commit()
    chat.create_message(db, conv.id, bot, f"Welcome to Signal, {user.display_name}! 🎉 Say 'help' to see what I can do.")
