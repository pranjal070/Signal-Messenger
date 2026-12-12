"""Startup housekeeping for users. The app ships with NO demo accounts.
- ensure_bot: the always-online Signal Bot that welcomes new users.
- purge_demo_accounts: removes demo users left behind by older versions of this project (<name>@demo.test)
  together with their chats, so an existing signal.db is cleaned automatically on the next start."""
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from .models import Conversation, ConversationMember, User
from .services.bot import BOT_USERNAME


def ensure_bot(db: Session) -> User:
    bot = db.scalars(select(User).where(User.username == BOT_USERNAME)).first()
    if not bot:
        bot = User(username=BOT_USERNAME, display_name="Signal Bot", is_bot=True, avatar_color="#2C6BED",
                   about="Always online. Say hi!")
        db.add(bot)
        db.commit()
    return bot


def purge_demo_accounts(db: Session) -> int:
    ids = db.scalars(select(User.id).where(User.email.like("%@demo.test"), User.is_bot.is_(False))).all()
    if not ids:
        return 0
    db.execute(delete(User).where(User.id.in_(ids)))  # FK ON DELETE CASCADE removes contacts, messages, memberships
    db.flush()
    members = select(ConversationMember.conversation_id).group_by(ConversationMember.conversation_id)
    lonely = db.scalars(members.having(func.count() < 2)).all()   # chats left with <2 people
    empty = db.scalars(select(Conversation.id).where(~Conversation.id.in_(members))).all()
    gone = set(lonely) | set(empty)
    if gone:
        db.execute(delete(Conversation).where(Conversation.id.in_(gone)))
    db.commit()
    return len(ids)


# ------------------------------------------------------------------ optional sample data
SAMPLE_USERS = [
    ("sample_alex", "alex@sample.local", "Alex Morgan", "#3A76F0", "Coffee first, code later ☕"),
    ("sample_riya", "riya@sample.local", "Riya Sharma", "#D6336C", "Privacy matters 🔒"),
]
# (sender index, text, minutes ago, reply-to line index or None, reaction by the other person)
SAMPLE_CHAT = [
    (0, "Hey Riya! Did you see the new Signal Clone build?", 190, None, None),
    (1, "Hi Alex! Yes, the real-time updates feel instant.", 185, None, "👍"),
    (0, "Try replying to a message or reacting with an emoji.", 180, 1, None),
    (1, "Nice, replies work. Sending a photo next.", 120, 2, "❤️"),
    (0, "Tip: open Info and turn on disappearing messages. They vanish live.", 60, None, None),
    (1, "Will do. Talk soon!", 3, None, None),
]


def seed_sample_data(db: Session) -> str:
    """Opt-in (SEED_SAMPLE_DATA=true): two sample users and one conversation so the app is usable on first open.
    Idempotent. The shared password comes from SAMPLE_PASSWORD (never hardcoded); without it nothing is created."""
    from datetime import timedelta

    from .config import settings
    from .models import (Contact, MessageReaction, MessageReceipt, Message, utcnow)
    from .utils.passwords import hash_password, validate_strength

    if not settings.SAMPLE_PASSWORD:
        return "Sample data skipped: set SAMPLE_PASSWORD to enable it."
    try:
        validate_strength(settings.SAMPLE_PASSWORD)
    except ValueError as e:
        return f"Sample data skipped: SAMPLE_PASSWORD is too weak ({e})."
    if db.scalars(select(User).where(User.email.in_([u[1] for u in SAMPLE_USERS]))).first():
        return "Sample data already present."

    pw = hash_password(settings.SAMPLE_PASSWORD)
    users = []
    for username, email, name, color, about in SAMPLE_USERS:
        u = User(username=username, email=email, password_hash=pw, email_verified=True,
                 display_name=name, avatar_color=color, about=about)
        db.add(u)
        users.append(u)
    db.flush()
    a, b = users
    start = utcnow() - timedelta(minutes=200)
    conv = Conversation(type="direct", direct_key=f"{min(a.id, b.id)}:{max(a.id, b.id)}", created_by=a.id, created_at=start)
    db.add(conv)
    db.flush()
    db.add_all([ConversationMember(conversation_id=conv.id, user_id=u.id, joined_at=start) for u in users])
    db.add_all([Contact(owner_id=a.id, contact_user_id=b.id), Contact(owner_id=b.id, contact_user_id=a.id)])
    made: list[Message] = []
    for i, (who, text, mins, reply, react) in enumerate(SAMPLE_CHAT):
        when = utcnow() - timedelta(minutes=mins)
        m = Message(conversation_id=conv.id, sender_id=users[who].id, body=text, created_at=when,
                    reply_to_id=made[reply].id if reply is not None else None)
        db.add(m)
        db.flush()
        other = users[1 - who]
        last = i == len(SAMPLE_CHAT) - 1   # the final message stays unread for Alex so the badge shows
        db.add(MessageReceipt(message_id=m.id, user_id=other.id, delivered_at=when, read_at=None if last else when))
        if react:
            db.add(MessageReaction(message_id=m.id, user_id=other.id, emoji=react))
        made.append(m)
    db.commit()
    return "Seeded 2 sample users (alex@sample.local, riya@sample.local) with one conversation."
