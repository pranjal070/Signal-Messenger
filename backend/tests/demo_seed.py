"""TEST FIXTURE ONLY (not used by the app): demo users/chats for tests/smoke_test.py.
Original usage notes:
Creates 5 demo users + a bot, contacts, 6 direct chats, 2 groups, ~60 messages across several days,
and unread messages for Alice/Bob/Carol. Demo users log in with <username>@demo.test + SEED_PASSWORD."""
import sys
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import Base, SessionLocal, engine
from app.models import (Contact, Conversation, ConversationMember, Message, MessageReaction, MessageReceipt, User, utcnow)
from app.services.bot import BOT_USERNAME
from app.utils.passwords import hash_password

USERS = [
    ("alice", "+15550100001", "Alice Johnson", "#3A76F0", "Coffee first, code later ☕"),
    ("bob", "+15550100002", "Bob Smith", "#E5603B", "On a hike somewhere 🥾"),
    ("carol", "+15550100003", "Carol Diaz", "#9B59B6", "Design is how it works."),
    ("dave", "+15550100004", "Dave Lee", "#1FA37A", "Busy"),
    ("eve", "+15550100005", "Eve Martin", "#D6336C", "Privacy matters 🔒"),
]


def ago(minutes: int):
    return utcnow() - timedelta(minutes=minutes)


def direct(db: Session, a: User, b: User) -> Conversation:
    conv = Conversation(type="direct", direct_key=f"{min(a.id, b.id)}:{max(a.id, b.id)}", created_by=a.id,
                        created_at=ago(60 * 24 * 14))
    db.add(conv)
    db.flush()
    for u in (a, b):
        db.add(ConversationMember(conversation_id=conv.id, user_id=u.id, joined_at=ago(60 * 24 * 14)))
    return conv


def group(db: Session, name: str, desc: str, color: str, admin: User, members: list[User]) -> Conversation:
    conv = Conversation(type="group", name=name, description=desc, avatar_color=color, created_by=admin.id,
                        created_at=ago(60 * 24 * 14))
    db.add(conv)
    db.flush()
    db.add(ConversationMember(conversation_id=conv.id, user_id=admin.id, role="admin", joined_at=ago(60 * 24 * 14)))
    for u in members:
        db.add(ConversationMember(conversation_id=conv.id, user_id=u.id, joined_at=ago(60 * 24 * 14)))
    return conv


def say(db: Session, conv: Conversation, sender: User, text: str, minutes_ago: int, unread_for: set[int] = frozenset(),
        reply_to: Message | None = None, reactions: dict[int, str] | None = None) -> Message:
    when = ago(minutes_ago)
    msg = Message(conversation_id=conv.id, sender_id=sender.id, body=text, created_at=when,
                  reply_to_id=reply_to.id if reply_to else None)
    db.add(msg)
    db.flush()
    members = db.scalars(select(ConversationMember).where(ConversationMember.conversation_id == conv.id)).all()
    for m in members:
        if m.user_id == sender.id:
            continue
        unread = m.user_id in unread_for
        db.add(MessageReceipt(message_id=msg.id, user_id=m.user_id, delivered_at=when + timedelta(seconds=2),
                              read_at=None if unread else when + timedelta(minutes=1)))
    for uid, emoji in (reactions or {}).items():
        db.add(MessageReaction(message_id=msg.id, user_id=uid, emoji=emoji))
    db.flush()
    return msg


def ensure_bot(db: Session) -> User:
    bot = db.scalars(select(User).where(User.username == BOT_USERNAME)).first()
    if not bot:
        bot = User(username=BOT_USERNAME, display_name="Signal Bot", is_bot=True, avatar_color="#2C6BED",
                   about="Always online. Say hi!")
        db.add(bot)
        db.commit()
    return bot


def seed(db: Session) -> None:
    bot = ensure_bot(db)
    u = {}
    pw_hash = hash_password("Demo@12345")
    for username, phone, name, color, about in USERS:
        user = User(username=username, phone=phone, email=f"{username}@demo.test", email_verified=True, password_hash=pw_hash, display_name=name, avatar_color=color, about=about,
                    last_seen=ago({"alice": 1, "bob": 25, "carol": 190, "dave": 60 * 30, "eve": 60 * 72}[username]))
        db.add(user)
        u[username] = user
    db.flush()
    A, B, C, D, E = (u[k] for k in ("alice", "bob", "carol", "dave", "eve"))

    # contacts: everybody knows everybody (+ the bot)
    for owner in u.values():
        for other in list(u.values()) + [bot]:
            if owner.id != other.id:
                db.add(Contact(owner_id=owner.id, contact_user_id=other.id))

    # ---- direct chats
    ab = direct(db, A, B)
    m = say(db, ab, B, "Hey Alice! Are we still on for the demo tomorrow?", 60 * 26)
    say(db, ab, A, "Yes! I'll have the build ready by 10.", 60 * 26 - 4)
    m2 = say(db, ab, B, "Perfect. Can you share the link once it's deployed?", 60 * 25, reactions={A.id: "👍"})
    say(db, ab, A, "Sure thing 🚀", 60 * 25 - 2, reply_to=m2)
    say(db, ab, B, "Also — did you see the new design mockups?", 42, unread_for={A.id})
    say(db, ab, B, "Carol sent them over this morning. They look great.", 41, unread_for={A.id})

    ac = direct(db, A, C)
    say(db, ac, A, "Morning Carol, quick question about the onboarding screens", 60 * 50)
    say(db, ac, C, "Shoot!", 60 * 50 - 3)
    say(db, ac, A, "Should the avatar picker be a step of its own or part of the profile step?", 60 * 50 - 5)
    c3 = say(db, ac, C, "Same step — fewer taps. I'll update the Figma.", 60 * 49)
    say(db, ac, A, "Love it, thanks!", 60 * 49 - 2, reactions={C.id: "❤️"})

    ad = direct(db, A, D)
    say(db, ad, D, "Lunch today?", 60 * 5 + 20)
    say(db, ad, A, "Can't, deadline day 😅", 60 * 5)
    say(db, ad, D, "No worries, next week then.", 60 * 4 + 50)

    bc = direct(db, B, C)
    say(db, bc, B, "Carol, can you review my PR?", 60 * 9)
    say(db, bc, C, "On it after standup.", 60 * 8 + 40, unread_for=set())
    say(db, bc, C, "Left a few comments — mostly nits.", 60 * 3, )
    say(db, bc, B, "Thanks!", 60 * 2 + 50)
    say(db, bc, C, "Merged ✅", 15, unread_for={B.id})

    ce = direct(db, C, E)
    say(db, ce, E, "Did you try the new end-to-end encryption docs?", 60 * 70)
    say(db, ce, C, "Reading them tonight!", 60 * 69)
    say(db, ce, E, "Let me know what you think 🔒", 60 * 3 + 5, unread_for={C.id})

    abot = direct(db, A, bot)
    say(db, abot, bot, "Welcome to Signal, Alice! 🎉 Say 'help' to see what I can do.", 60 * 24 * 13)

    # ---- groups
    hikers = group(db, "Weekend Hikers 🥾", "Trail plans and photos", "#1FA37A", A, [B, C, D])
    say(db, hikers, A, "Anyone up for Mount Rainier this Saturday?", 60 * 30)
    say(db, hikers, B, "Count me in!", 60 * 29 + 40)
    g3 = say(db, hikers, C, "What's the forecast looking like?", 60 * 29 + 30)
    say(db, hikers, D, "Sunny until 3pm, then clouds.", 60 * 29, reply_to=g3, reactions={A.id: "🙏"})
    say(db, hikers, B, "I'll bring the snacks", 60 * 28)
    say(db, hikers, A, "Meet at 6am at the trailhead.", 60 * 27, reactions={B.id: "👍", C.id: "👍"})
    say(db, hikers, D, "Is 6am negotiable? 😴", 90, unread_for={A.id})
    say(db, hikers, C, "Absolutely not 😄", 85, unread_for={A.id})
    say(db, hikers, B, "See you all there!", 30, unread_for={A.id, D.id})

    phoenix = group(db, "Project Phoenix", "Q1 launch coordination", "#9B59B6", B, [A, C, E])
    say(db, phoenix, B, "Kickoff notes are in the shared doc.", 60 * 80)
    say(db, phoenix, E, "Security review is scheduled for Thursday.", 60 * 79)
    say(db, phoenix, C, "Design freeze is Friday EOD.", 60 * 78, reactions={B.id: "✅"})
    say(db, phoenix, A, "Backend API is ready for integration 💪", 60 * 7)
    say(db, phoenix, E, "Great work team. Let's sync tomorrow at 11.", 60 * 6 + 30, unread_for={A.id})
    db.commit()


def seed_if_empty(db: Session) -> None:
    ensure_bot(db)
    if db.scalars(select(User).where(User.username == "alice")).first() is None:
        seed(db)
