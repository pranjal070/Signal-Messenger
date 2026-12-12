from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Contact, User
from ..schemas import ProfileUpdate
from ..services import chat
from ..utils.security import get_current_user
from ..websocket import manager

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return chat.ser_user(user, private=True)


@router.patch("/me")
async def update_me(body: ProfileUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if body.display_name is not None:
        user.display_name = body.display_name.strip() or user.display_name
    if body.about is not None:
        user.about = body.about
    if body.avatar_color:
        user.avatar_color = body.avatar_color
    if body.remove_avatar:
        user.avatar_url = None
    elif body.avatar_url:
        user.avatar_url = body.avatar_url
    db.commit()
    await manager.broadcast({"type": "user.updated", "user": chat.ser_user(user)})
    return chat.ser_user(user, private=True)


@router.get("/search")
def search_users(q: str = Query(min_length=1, max_length=40), user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    raw = q.strip().lstrip("@")
    term = f"%{raw}%"
    # emails are private: only an exact match finds a user by email
    rows = db.scalars(select(User).where(User.id != user.id, or_(
        User.username.ilike(term), User.display_name.ilike(term), User.phone.like(term), User.email == raw.lower())).limit(25)).all()
    contact_ids = set(db.scalars(select(Contact.contact_user_id).where(Contact.owner_id == user.id)))
    return [{**chat.ser_user(u), "is_contact": u.id in contact_ids} for u in rows]


@router.get("/{user_id}")
def get_user(user_id: int, _: User = Depends(get_current_user), db: Session = Depends(get_db)):
    from fastapi import HTTPException
    u = db.get(User, user_id)
    if not u:
        raise HTTPException(404, "User not found")
    return chat.ser_user(u)
