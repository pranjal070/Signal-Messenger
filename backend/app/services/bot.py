"""A tiny always-online demo bot so a single logged-in user can try real-time chat immediately."""
import asyncio
import random
from datetime import datetime, timezone

from sqlalchemy import select

from ..database import SessionLocal
from ..models import ConversationMember, User
from ..websocket import manager
from . import chat

BOT_USERNAME = "signalbot"
JOKES = ["Why do programmers prefer dark mode? Because light attracts bugs.",
         "There are 10 kinds of people: those who understand binary and those who don't.",
         "A SQL query walks into a bar, walks up to two tables and asks: 'Can I join you?'"]


def reply_for(text: str) -> str:
    t = text.lower().strip()
    if any(w in t for w in ("hi", "hello", "hey")) and len(t) < 20:
        return "Hello! 👋 I'm the demo bot. Try sending an image, reacting to this message, or typing 'help'."
    if "help" in t:
        return "I can echo what you say, tell a 'joke', or give the 'time'. Messages, typing, receipts and reactions are all real-time."
    if "joke" in t:
        return random.choice(JOKES)
    if "time" in t:
        return f"It's {datetime.now(timezone.utc):%H:%M} UTC."
    return f"You said: “{text[:200]}”"


async def bot_respond(conv_id: int, bot_id: int, user_text: str) -> None:
    """Mark the user's messages read, show typing, then reply."""
    await asyncio.sleep(0.6)
    with SessionLocal() as db:
        ids = chat.mark_conversation_read(db, conv_id, bot_id)
        await chat.notify_status_changes(db, ids)
        recipients = chat.member_ids(db, conv_id)
    await manager.send_users(recipients, {"type": "typing", "conversation_id": conv_id, "user_id": bot_id, "is_typing": True})
    await asyncio.sleep(1.2)
    with SessionLocal() as db:
        bot = db.get(User, bot_id)
        msg = chat.create_message(db, conv_id, bot, reply_for(user_text))
        await manager.send_users(recipients, {"type": "typing", "conversation_id": conv_id, "user_id": bot_id, "is_typing": False})
        await chat.push_new_message(db, msg)


def maybe_trigger_bot(db, conv, sender_id: int, text: str) -> None:
    if conv.type != "direct":
        return
    other = db.scalars(select(ConversationMember).where(
        ConversationMember.conversation_id == conv.id, ConversationMember.user_id != sender_id)).first()
    if other and other.user.is_bot:
        asyncio.create_task(bot_respond(conv.id, other.user_id, text or "(attachment)"))
