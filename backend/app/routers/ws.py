"""WebSocket endpoint.  Connect:  ws://host/ws?token=<JWT>

Client -> server:  {"type":"typing","conversation_id":1,"is_typing":true} | {"type":"ping"}
Server -> client:  ready, pong, message.new, message.status, message.deleted, message.expired, message.reaction,
                   typing, presence, user.updated, conversation.updated, conversation.removed, conversation.read
"""
import json

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from ..database import SessionLocal
from ..models import User, utcnow
from ..services import chat
from ..utils.security import TokenError, user_from_token
from ..websocket import manager

router = APIRouter()


@router.websocket("/ws")
async def websocket_endpoint(ws: WebSocket, token: str = ""):
    user_id = None
    with SessionLocal() as db:
        try:
            user_id = user_from_token(db, token)[0].id
        except (TokenError, ValueError):
            pass
    if user_id is None:
        await ws.accept()
        await ws.close(code=4401, reason="Unauthorized")
        return
    await ws.accept()
    first = await manager.connect(user_id, ws)
    with SessionLocal() as db:
        # 1) anything sent while we were offline is now "delivered"
        delivered = chat.mark_pending_delivered(db, user_id)
        await chat.notify_status_changes(db, delivered)
        u = db.get(User, user_id)
        snapshot = {"type": "ready", "online_user_ids": manager.online_ids(),
                    "bot_ids": list(db.scalars(select(User.id).where(User.is_bot.is_(True))))}
        await ws.send_json(snapshot)
        if first:
            await manager.broadcast({"type": "presence", "user_id": user_id, "is_online": True, "last_seen": chat.iso(utcnow())})
    try:
        while True:
            raw = await ws.receive_text()
            try:
                data = json.loads(raw)
            except json.JSONDecodeError:
                continue
            kind = data.get("type")
            if kind == "ping":
                await ws.send_json({"type": "pong"})
            elif kind == "typing":
                conv_id = data.get("conversation_id")
                if not isinstance(conv_id, int):
                    continue
                with SessionLocal() as db:
                    if not chat.get_member(db, conv_id, user_id):
                        continue
                    from ..services import relations
                    gone = relations.blocked_me(db, user_id)
                    others = [i for i in chat.member_ids(db, conv_id) if i != user_id and i not in gone]
                await manager.send_users(others, {"type": "typing", "conversation_id": conv_id, "user_id": user_id,
                                                  "is_typing": bool(data.get("is_typing"))})
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        offline = manager.disconnect(user_id, ws)
        if offline:
            now = utcnow()
            with SessionLocal() as db:
                u = db.get(User, user_id)
                if u:
                    u.last_seen = now
                    db.commit()
            await manager.broadcast({"type": "presence", "user_id": user_id, "is_online": False, "last_seen": chat.iso(now)})
