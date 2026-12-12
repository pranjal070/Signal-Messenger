"""File uploads (message attachments and avatars). Files are served from /uploads."""
import re
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import Attachment, User
from ..services import chat
from ..utils.security import TokenError, decode_token, get_current_user, bearer

router = APIRouter(tags=["attachments"])
BLOCKED_EXT = {".exe", ".bat", ".cmd", ".sh", ".js", ".html", ".htm", ".svg", ".php", ".msi", ".com", ".scr"}


async def _save(file: UploadFile) -> tuple[str, str, int]:
    name = re.sub(r"[^\w.\- ]", "_", Path(file.filename or "file").name)[:120] or "file"
    ext = Path(name).suffix.lower()
    if ext in BLOCKED_EXT:
        raise HTTPException(415, "This file type is not allowed")
    data = await file.read(settings.MAX_UPLOAD_BYTES + 1)
    if len(data) > settings.MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"File too large (max {settings.MAX_UPLOAD_BYTES // 1024 // 1024} MB)")
    if not data:
        raise HTTPException(422, "Empty file")
    stored = f"{uuid.uuid4().hex}{ext}"
    (settings.UPLOAD_DIR / stored).write_bytes(data)
    return name, stored, len(data)


@router.post("/attachments", status_code=201)
async def upload_attachment(file: UploadFile = File(...), user: User = Depends(get_current_user),
                            db: Session = Depends(get_db)):
    """Upload first, then reference the returned id in POST /conversations/{id}/messages."""
    name, stored, size = await _save(file)
    att = Attachment(uploader_id=user.id, filename=name, stored_name=stored,
                     content_type=file.content_type or "application/octet-stream", size=size)
    db.add(att)
    db.commit()
    return chat.ser_attachment(att)


def avatar_uploader(creds: HTTPAuthorizationCredentials | None = Depends(bearer)) -> None:
    """Avatars may be uploaded with a session token or, during onboarding, a signup token."""
    if creds:
        for purpose in ("access", "signup"):
            try:
                decode_token(creds.credentials, purpose)
                return
            except TokenError:
                continue
    raise HTTPException(401, "Not authenticated")


@router.post("/uploads/avatar", status_code=201)
async def upload_avatar(file: UploadFile = File(...), _: None = Depends(avatar_uploader)):
    if not (file.content_type or "").startswith("image/"):
        raise HTTPException(415, "Avatar must be an image")
    _, stored, _ = await _save(file)
    return {"url": f"/uploads/{stored}"}
