"""In-memory WebSocket connection registry (single-process). One user may have many sockets
(multiple tabs/devices). For multi-instance deployment swap this for Redis pub/sub."""
import asyncio
import logging
from collections import defaultdict

from fastapi import WebSocket

log = logging.getLogger("ws")


class ConnectionManager:
    def __init__(self) -> None:
        self.connections: dict[int, set[WebSocket]] = defaultdict(set)

    def is_online(self, user_id: int) -> bool:
        return bool(self.connections.get(user_id))

    def online_ids(self) -> list[int]:
        return [uid for uid, s in self.connections.items() if s]

    async def connect(self, user_id: int, ws: WebSocket) -> bool:
        """Register socket; returns True if this is the user's first connection."""
        first = not self.is_online(user_id)
        self.connections[user_id].add(ws)
        return first

    def disconnect(self, user_id: int, ws: WebSocket) -> bool:
        """Remove socket; returns True if user is now fully offline."""
        self.connections[user_id].discard(ws)
        if not self.connections[user_id]:
            self.connections.pop(user_id, None)
            return True
        return False

    async def send_user(self, user_id: int, payload: dict) -> None:
        for ws in list(self.connections.get(user_id, ())):
            try:
                await ws.send_json(payload)
            except Exception:  # dead socket; the receive loop will clean it up
                log.debug("send failed for user %s", user_id)

    async def send_users(self, user_ids, payload: dict) -> None:
        await asyncio.gather(*(self.send_user(uid, payload) for uid in set(user_ids)))

    async def broadcast(self, payload: dict) -> None:
        await self.send_users(list(self.connections.keys()), payload)


manager = ConnectionManager()
