from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..database import get_db
from ..models import Contact, User
from ..schemas import ContactIn
from ..services import chat
from ..utils.security import get_current_user
from ..utils.identifiers import find_user

router = APIRouter(prefix="/contacts", tags=["contacts"])


def ser_contact(c: Contact) -> dict:
    return {"id": c.id, "nickname": c.nickname, "created_at": chat.iso(c.created_at), "user": chat.ser_user(c.contact_user)}


@router.get("")
def list_contacts(q: str | None = Query(default=None, max_length=40), user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    rows = db.scalars(select(Contact).where(Contact.owner_id == user.id).options(selectinload(Contact.contact_user))).all()
    out = [ser_contact(c) for c in rows]
    if q:
        t = q.lower().lstrip("@")
        out = [c for c in out if t in c["user"]["display_name"].lower() or t in c["user"]["username"]
               or t in (c["user"]["phone"] or "")]
    return sorted(out, key=lambda c: c["user"]["display_name"].lower())


@router.post("", status_code=201)
def add_contact(body: ContactIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    target = None
    if body.user_id:
        target = db.get(User, body.user_id)
    elif body.identifier:
        target = find_user(db, body.identifier)
    else:
        raise HTTPException(422, "Provide user_id or identifier")
    if not target:
        raise HTTPException(404, "No Signal user found with that email or username")
    if target.id == user.id:
        raise HTTPException(422, "You can't add yourself")
    existing = db.scalars(select(Contact).where(Contact.owner_id == user.id, Contact.contact_user_id == target.id)).first()
    if existing:
        return ser_contact(existing)
    c = Contact(owner_id=user.id, contact_user_id=target.id, nickname=body.nickname)
    db.add(c)
    db.commit()
    c.contact_user = target
    return ser_contact(c)


@router.delete("/{contact_id}", status_code=204)
def remove_contact(contact_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    c = db.get(Contact, contact_id)
    if not c or c.owner_id != user.id:
        raise HTTPException(404, "Contact not found")
    db.delete(c)
    db.commit()
