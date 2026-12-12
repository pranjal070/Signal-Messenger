"""Status updates (text, photo, video) that expire after 24 hours, with per-user privacy.

Privacy is enforced here, on the server, for the feed, for marking a status viewed and for the media file itself.
Media lives in a private folder (not the public /uploads) and is only served by GET /status/{id}/media after the
same check, so a hidden person cannot fetch it even if they somehow learned the id."""
import re
import uuid
from datetime import timedelta
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import Status, StatusView, User, utcnow
from ..services import chat, privacy, relations
from ..services.statuses import remove_media
from ..utils.security import get_current_user

router = APIRouter(prefix="/status", tags=["status"])
TTL = timedelta(hours=24)
IMAGE_EXT = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".gif": "image/gif", ".webp": "image/webp"}
VIDEO_EXT = {".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime"}
MEDIA_NAME = re.compile(r"^[0-9a-f]{32}\.[a-z0-9]{2,5}$")


class StatusIn(BaseModel):
    kind: str
    body: str = ""
    bg_color: str = "#3A76F0"
    media: str | None = None  # the name returned by POST /status/media

    @field_validator("kind")
    @classmethod
    def _kind(cls, v):
        if v not in ("text", "image", "video"):
            raise ValueError("kind must be 'text', 'image' or 'video'")
        return v

    @field_validator("body")
    @classmethod
    def _body(cls, v):
        return v.strip()[:700]

    @field_validator("bg_color")
    @classmethod
    def _color(cls, v):
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", v):
            raise ValueError("bg_color must look like #3A76F0")
        return v


class PrivacyIn(BaseModel):
    mode: str
    except_ids: list[int] = Field(default_factory=list, max_length=500)
    only_ids: list[int] = Field(default_factory=list, max_length=500)


def _iso(d):
    return d.isoformat() + "Z"


def _ser(s: Status, viewed: bool | None = None, views: int | None = None) -> dict:
    media = f"/status/{s.id}/media" if s.media_name else s.image_url  # legacy rows keep their old public image
    out = {"id": s.id, "kind": s.kind, "body": s.body, "bg_color": s.bg_color, "media_url": media, "image_url": media,
           "created_at": _iso(s.created_at), "expires_at": _iso(s.expires_at)}
    if viewed is not None:
        out["viewed"] = viewed
    if views is not None:
        out["view_count"] = views
    return out


# ------------------------------------------------------------------ upload + create

@router.post("/media", status_code=201)
async def upload_media(file: UploadFile = File(...), user: User = Depends(get_current_user)):
    ext = Path(file.filename or "").suffix.lower()
    kind = "image" if ext in IMAGE_EXT else "video" if ext in VIDEO_EXT else None
    ctype = (file.content_type or "").lower()
    if kind is None or not ctype.startswith(kind + "/"):
        raise HTTPException(415, "Choose a photo (JPG, PNG, GIF, WebP) or a video (MP4, WebM, MOV)")
    data = await file.read(settings.MAX_STATUS_MEDIA_BYTES + 1)
    if not data:
        raise HTTPException(422, "Empty file")
    if len(data) > settings.MAX_STATUS_MEDIA_BYTES:
        raise HTTPException(413, f"File too large (max {settings.MAX_STATUS_MEDIA_BYTES // 1024 // 1024} MB)")
    name = f"{uuid.uuid4().hex}{ext}"
    (settings.STATUS_MEDIA_DIR / name).write_bytes(data)
    return {"media": name, "kind": kind}


@router.post("", status_code=201)
async def create_status(body: StatusIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if body.kind == "text" and not body.body:
        raise HTTPException(422, "Write something for your status")
    media = None
    if body.kind in ("image", "video"):
        ext = Path(body.media or "").suffix.lower()
        allowed = IMAGE_EXT if body.kind == "image" else VIDEO_EXT
        if not body.media or not MEDIA_NAME.match(body.media) or ext not in allowed or not (settings.STATUS_MEDIA_DIR / body.media).is_file():
            raise HTTPException(422, f"Add a {body.kind} for your status")
        if db.scalars(select(Status.id).where(Status.media_name == body.media)).first():
            raise HTTPException(422, "This file is already used by another status")
        media = body.media
    now = utcnow()
    st = Status(user_id=user.id, kind=body.kind, body=body.body, bg_color=body.bg_color, media_name=media,
                created_at=now, expires_at=now + TTL)
    db.add(st)
    db.commit()
    return _ser(st, views=0)


# ------------------------------------------------------------------ privacy settings (mine only)

def _privacy_payload(db: Session, user_id: int) -> dict:
    p = privacy.get_privacy(db, user_id)
    users = db.scalars(select(User).where(User.id.in_(relations.contact_ids(db, user_id) or {0})).order_by(User.display_name)).all()
    return {**p, "contacts": [chat.ser_user(u) for u in users]}


@router.get("/privacy")
def get_privacy(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _privacy_payload(db, user.id)


@router.put("/privacy")
def put_privacy(body: PrivacyIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    privacy.set_privacy(db, user.id, body.mode, body.except_ids, body.only_ids)
    return _privacy_payload(db, user.id)


# ------------------------------------------------------------------ feed + viewing

@router.get("")
def feed(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    now = utcnow()
    mine = db.scalars(select(Status).where(Status.user_id == user.id, Status.expires_at > now).order_by(Status.created_at)).all()
    counts: dict[int, int] = {}
    if mine:
        for sid in db.scalars(select(StatusView.status_id).where(StatusView.status_id.in_([m.id for m in mine]))).all():
            counts[sid] = counts.get(sid, 0) + 1
    rows = db.scalars(select(Status).join(User, User.id == Status.user_id).where(
        Status.user_id != user.id, Status.expires_at > now, User.is_bot.is_(False)).order_by(Status.created_at)).all()
    allowed = privacy.visible_author_ids(db, user.id, {r.user_id for r in rows}) if rows else set()
    rows = [r for r in rows if r.user_id in allowed]
    others = []
    if rows:
        seen = set(db.scalars(select(StatusView.status_id).where(
            StatusView.viewer_id == user.id, StatusView.status_id.in_([r.id for r in rows]))).all())
        by_user: dict[int, list[Status]] = {}
        for r in rows:
            by_user.setdefault(r.user_id, []).append(r)
        for uid, items in by_user.items():
            others.append({"user": chat.ser_user(db.get(User, uid)), "statuses": [_ser(i, viewed=i.id in seen) for i in items],
                           "all_viewed": all(i.id in seen for i in items), "latest_at": _iso(items[-1].created_at)})
        others.sort(key=lambda o: (o["all_viewed"], _neg(o["latest_at"])))
    return {"mine": [_ser(m, views=counts.get(m.id, 0)) for m in mine], "others": others}


def _neg(iso: str) -> str:  # sort newest first within a group using a string key
    return "".join(chr(255 - ord(c)) for c in iso)


def _viewable(db: Session, status_id: int, user: User) -> Status:
    """The one gate for everything that reads a status: unexpired AND (mine OR allowed by the author's privacy).
    Every refusal is the same 404, so nobody can tell 'hidden from me' from 'does not exist'."""
    st = db.get(Status, status_id)
    if not st or st.expires_at <= utcnow() or not privacy.can_view(db, user.id, st.user_id):
        raise HTTPException(404, "Status not found")
    return st


@router.post("/{status_id}/view")
def mark_viewed(status_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    st = _viewable(db, status_id, user)
    if st.user_id == user.id:
        return {"ok": True}
    if not db.scalars(select(StatusView).where(StatusView.status_id == status_id, StatusView.viewer_id == user.id)).first():
        db.add(StatusView(status_id=status_id, viewer_id=user.id))
        db.commit()
    return {"ok": True}


@router.get("/{status_id}/media")
def media(status_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    st = _viewable(db, status_id, user)
    if not st.media_name or not MEDIA_NAME.match(st.media_name):
        raise HTTPException(404, "Status not found")
    path = settings.STATUS_MEDIA_DIR / st.media_name
    if not path.is_file():
        raise HTTPException(404, "Status not found")
    ext = path.suffix.lower()
    return FileResponse(path, media_type=IMAGE_EXT.get(ext) or VIDEO_EXT.get(ext) or "application/octet-stream",
                        headers={"Cache-Control": "private, no-store"})


@router.get("/{status_id}/views")
def views(status_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    st = db.get(Status, status_id)
    if not st or st.user_id != user.id:  # only the author ever sees the viewer list
        raise HTTPException(404, "Status not found")
    rows = db.execute(select(StatusView, User).join(User, User.id == StatusView.viewer_id)
                      .where(StatusView.status_id == status_id).order_by(StatusView.viewed_at.desc())).all()
    return [{"user": chat.ser_user(u), "viewed_at": _iso(v.viewed_at)} for v, u in rows]


@router.delete("/{status_id}")
def delete_status(status_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    st = db.get(Status, status_id)
    if not st or st.user_id != user.id:
        raise HTTPException(404, "Status not found")
    remove_media(st.media_name)
    db.execute(delete(Status).where(Status.id == status_id))
    db.commit()
    return {"ok": True}
