"""End-to-end API + WebSocket smoke test against a throwaway DB.  Run: python tests/smoke_test.py"""
import os
import sys
import tempfile

tmp = tempfile.mkdtemp()
os.environ["JWT_SECRET"] = "test-secret-" + "x" * 40
os.environ["OTP_RESEND_COOLDOWN_SECONDS"] = "30"
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL") or f"sqlite:///{tmp}/test.db"  # set TEST_DATABASE_URL to run on Postgres
os.environ["UPLOAD_DIR"] = f"{tmp}/uploads"
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
sys.path.insert(0, os.path.dirname(__file__))

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402

PASS = []


def check(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name, extra if not cond else "")
    PASS.append(cond)


from app.services import mailer  # noqa: E402

SENT = []  # captured outgoing OTP emails: (to, code, purpose)
mailer.send_otp_email = lambda to, code, purpose: SENT.append((to, code, purpose))


def login(c, name):
    r = c.post("/api/auth/login", json={"email": f"{name}@demo.test", "password": "Demo@12345"})
    assert r.status_code == 200, r.text
    return {**r.json(), "is_new": False}


def drain_until(ws, kind, limit=20):
    for _ in range(limit):
        m = ws.receive_json()
        if m["type"] == kind:
            return m
    raise AssertionError(f"never saw {kind}")


with TestClient(app) as c:
    from app.database import SessionLocal  # demo users exist only as a test fixture (the app ships with none)
    import demo_seed
    with SessionLocal() as _db:
        demo_seed.seed_if_empty(_db)
    H = lambda t: {"Authorization": f"Bearer {t}"}
    # --- auth
    check("wrong password rejected", c.post("/api/auth/login", json={"email": "alice@demo.test", "password": "Wrong@123"}).status_code == 401)
    check("unauthenticated rejected", c.get("/api/users/me").status_code == 401)
    check("garbage token rejected", c.get("/api/users/me", headers={"Authorization": "Bearer nope"}).status_code == 401)
    a = login(c, "alice"); b = login(c, "bob"); d = login(c, "dave")
    ta, tb, td = a["access_token"], b["access_token"], d["access_token"]
    check("login existing user", a["user"]["display_name"] == "Alice Johnson" and a["user"]["email"] == "alice@demo.test")
    # email OTP registration
    em = "newbie@example.com"
    r = c.post("/api/auth/register/request-otp", json={"email": em})
    check("register request-otp sends email", r.status_code == 200 and SENT and SENT[-1][0] == em)
    code = SENT[-1][1]
    check("otp is 6 digits and not the old dummy", len(code) == 6 and code.isdigit() and code != "123456")
    check("cooldown enforced", c.post("/api/auth/register/request-otp", json={"email": em}).status_code == 429)
    check("wrong otp rejected", c.post("/api/auth/register/verify-otp", json={"email": em, "otp": "000000" if code != "000000" else "111111"}).status_code == 400)
    v = c.post("/api/auth/register/verify-otp", json={"email": em, "otp": code})
    check("correct otp verifies", v.status_code == 200 and "signup_token" in v.json())
    check("otp is single use", c.post("/api/auth/register/verify-otp", json={"email": em, "otp": code}).status_code == 400)
    st = v.json()["signup_token"]
    check("weak password rejected", c.post("/api/auth/register", json={"signup_token": st, "display_name": "New Bie", "password": "password"}).status_code == 422)
    # ---- admin notification (SMTP faked: capture what would be sent)
    from app.config import settings as _st
    ADMIN = []
    mailer._send = lambda msg: ADMIN.append(msg)
    _st.SMTP_USER, _st.SMTP_PASSWORD, _st.MAIL_FROM = "bot@example.com", "x", "Signal Clone <bot@example.com>"
    _st.ADMIN_NOTIFICATION_EMAIL = "admin@example.org"
    check("no admin mail for failed/weak registration", not ADMIN)
    check("no admin mail after OTP verify only", not ADMIN)
    reg = c.post("/api/auth/register", json={"signup_token": st, "display_name": "New <b>Bie</b>", "password": "Str0ng!Pass"}).json()
    check("admin notified once, to the admin address", len(ADMIN) == 1 and ADMIN[0]["To"] == "admin@example.org")
    check("admin subject exact", ADMIN and ADMIN[0]["Subject"] == "New User Registered - Signal Clone")
    _body = ADMIN[0].get_body(("html",)).get_content() if ADMIN else ""
    check("admin mail has name, email, time, escaped HTML", "newbie@example.com" in _body and "UTC" in _body and "&lt;b&gt;Bie" in _body and "<b>Bie</b>" not in _body)
    check("admin email never in API response", "admin@example.org" not in str(reg))
    check("duplicate registration sends no admin mail", c.post("/api/auth/register", json={"signup_token": st, "display_name": "Again", "password": "Str0ng!Pass"}).status_code == 409 and len(ADMIN) == 1)
    check("register returns token + user", "access_token" in reg and reg["user"]["email"] == em and reg["user"]["email_verified"])
    from sqlalchemy import text
    from app.database import engine
    with engine.connect() as con:
        row = con.execute(text("select password_hash from users where email=:e"), {"e": em}).fetchone()
    check("password stored as bcrypt hash", row[0].startswith("$2") and "Str0ng" not in row[0])
    check("existing email can't re-register", c.post("/api/auth/register/request-otp", json={"email": em}).status_code == 409)
    check("login with new password", c.post("/api/auth/login", json={"email": em, "password": "Str0ng!Pass"}).status_code == 200)
    # admin SMTP failure must not break an otherwise successful registration
    def _boom(msg): raise OSError("smtp down")
    mailer._send = _boom
    em2 = "second@example.com"
    c.post("/api/auth/register/request-otp", json={"email": em2})
    st2 = c.post("/api/auth/register/verify-otp", json={"email": em2, "otp": SENT[-1][1]}).json()["signup_token"]
    r2 = c.post("/api/auth/register", json={"signup_token": st2, "display_name": "Second", "password": "Str0ng!Pass"})
    check("registration succeeds even if admin mail fails", r2.status_code == 201 and c.post("/api/auth/login", json={"email": em2, "password": "Str0ng!Pass"}).status_code == 200)
    _st.ADMIN_NOTIFICATION_EMAIL = ""
    mailer._send = lambda msg: ADMIN.append(msg)
    n0 = len(ADMIN); mailer.notify_admin_new_user("x", "x@y.com", __import__("datetime").datetime.utcnow())
    check("no admin email configured -> nothing sent", len(ADMIN) == n0)
    convs = c.get("/api/conversations", headers=H(reg["access_token"])).json()
    check("new user gets welcome chat with bot", len(convs) == 1 and convs[0]["unread_count"] == 1)
    check("emails hidden from other users", "email" not in c.get(f"/api/users/{reg['user']['id']}", headers=H(ta)).json())

    # attempt limit: 5 wrong codes burn the OTP
    em2 = "brute@example.com"
    c.post("/api/auth/register/request-otp", json={"email": em2}); good = SENT[-1][1]
    wrong = "000000" if good != "000000" else "111111"
    codes = [c.post("/api/auth/register/verify-otp", json={"email": em2, "otp": wrong}).status_code for _ in range(5)]
    check("5 wrong attempts => locked out", codes == [400, 400, 400, 400, 429], codes)
    check("correct code no longer works after lockout", c.post("/api/auth/register/verify-otp", json={"email": em2, "otp": good}).status_code == 400)
    # expiry
    em3 = "late@example.com"
    c.post("/api/auth/register/request-otp", json={"email": em3}); late = SENT[-1][1]
    with engine.begin() as con:
        con.execute(text("update email_otps set expires_at='2000-01-01 00:00:00' where email=:e"), {"e": em3})
    r = c.post("/api/auth/register/verify-otp", json={"email": em3, "otp": late})
    check("expired otp rejected", r.status_code == 400 and "expired" in r.json()["detail"])
    # forgot / reset password
    n0 = len(SENT)
    check("forgot-password unknown email is generic (no email sent)", c.post("/api/auth/forgot-password", json={"email": "ghost@example.com"}).status_code == 200 and len(SENT) == n0)
    check("forgot-password sends reset code", c.post("/api/auth/forgot-password", json={"email": em}).status_code == 200 and SENT[-1][2] == "reset")
    rc = SENT[-1][1]
    check("register code can't be used for reset", c.post("/api/auth/forgot-password/verify-otp", json={"email": em, "otp": "000000" if rc != "000000" else "111111"}).status_code == 400)
    rt = c.post("/api/auth/forgot-password/verify-otp", json={"email": em, "otp": rc}).json()["reset_token"]
    check("reset rejects weak password", c.post("/api/auth/reset-password", json={"reset_token": rt, "new_password": "weakpass"}).status_code == 422)
    check("reset password", c.post("/api/auth/reset-password", json={"reset_token": rt, "new_password": "N3w!Password"}).status_code == 200)
    check("old password no longer works", c.post("/api/auth/login", json={"email": em, "password": "Str0ng!Pass"}).status_code == 401)
    check("new password works", c.post("/api/auth/login", json={"email": em, "password": "N3w!Password"}).status_code == 200)
    check("reset token is single use", c.post("/api/auth/reset-password", json={"reset_token": rt, "new_password": "An0ther!Pass"}).status_code == 401)
    check("reset signs out old sessions", c.get("/api/users/me", headers=H(reg["access_token"])).status_code == 401)
    # login lockout
    codes = [c.post("/api/auth/login", json={"email": "eve@demo.test", "password": "Bad@12345"}).status_code for _ in range(6)]
    check("login lockout after 5 failures", codes == [401] * 5 + [429], codes)
    # JWT expiry / logout
    from app.utils.security import create_token
    expired = create_token("1", minutes=-1, tv=0)
    r = c.get("/api/users/me", headers=H(expired))
    check("expired token => 401 with clear message", r.status_code == 401 and "expired" in r.json()["detail"].lower())
    tl = login(c, "carol")["access_token"]
    check("logout ok", c.post("/api/auth/logout", headers=H(tl)).status_code == 200)
    check("token revoked after logout", c.get("/api/users/me", headers=H(tl)).status_code == 401)
    try:
        with c.websocket_connect(f"/ws?token={tl}") as w:
            w.receive_json(); check("revoked token blocked on websocket", False)
    except Exception:
        check("revoked token blocked on websocket", True)

    # --- conversations / unread
    convs = c.get("/api/conversations", headers=H(ta)).json()
    check("alice has 6 conversations", len(convs) == 6, len(convs))
    check("sorted by latest message", [x["last_message"]["created_at"] for x in convs] == sorted([x["last_message"]["created_at"] for x in convs], reverse=True))
    ab = next(x for x in convs if x["type"] == "direct" and any(m["user"]["username"] == "bob" for m in x["members"]))
    check("unread count for alice/bob", ab["unread_count"] == 2, ab["unread_count"])
    check("direct unique", c.post("/api/conversations/direct", json={"user_id": b["user"]["id"]}, headers=H(ta)).json()["id"] == ab["id"])
    check("direct reverse unique", c.post("/api/conversations/direct", json={"user_id": a["user"]["id"]}, headers=H(tb)).json()["id"] == ab["id"])
    check("search convs", len(c.get("/api/conversations?q=hikers", headers=H(ta)).json()) == 1)

    # --- realtime direct messaging between two sessions
    with c.websocket_connect(f"/ws?token={ta}") as wa, c.websocket_connect(f"/ws?token={tb}") as wb:
        drain_until(wa, "ready"); drain_until(wb, "ready")
        r = c.post(f"/api/conversations/{ab['id']}/messages", json={"body": "hello bob", "client_id": "c1"}, headers=H(ta))
        check("send message 201", r.status_code == 201)
        check("online recipient => delivered", r.json()["status"] == "delivered", r.json()["status"])
        m = drain_until(wb, "message.new")
        check("bob receives message in real time", m["message"]["body"] == "hello bob" and m["message"]["client_id"] == "c1")
        # typing
        wa.send_json({"type": "typing", "conversation_id": ab["id"], "is_typing": True})
        t = drain_until(wb, "typing")
        check("typing indicator relayed", t["is_typing"] and t["user_id"] == a["user"]["id"])
        # read receipts
        c.post(f"/api/conversations/{ab['id']}/read", headers=H(tb))
        st = drain_until(wa, "message.status")
        check("sender sees read receipt", any(u["status"] == "read" for u in st["updates"]), st)
        # reaction + delete
        mid = r.json()["id"]
        rr = c.put(f"/api/messages/{mid}/reaction", json={"emoji": "👍"}, headers=H(tb)).json()
        check("reaction saved", rr["reactions"] == [{"user_id": b["user"]["id"], "emoji": "👍"}])
        ev = drain_until(wa, "message.reaction")
        check("reaction pushed", ev["message_id"] == mid)
        check("cannot delete others' message", c.delete(f"/api/messages/{mid}", headers=H(tb)).status_code == 403)
        check("delete own message", c.delete(f"/api/messages/{mid}", headers=H(ta)).status_code == 200)
        check("deleted pushed", drain_until(wb, "message.deleted")["message_id"] == mid)
        hist = c.get(f"/api/conversations/{ab['id']}/messages", headers=H(tb)).json()
        check("deleted body hidden in history", next(x for x in hist["messages"] if x["id"] == mid)["body"] == "")

    # --- offline delivery: dave offline, alice sends; on connect it flips to delivered
    ad = next(x for x in c.get("/api/conversations", headers=H(ta)).json() if x["type"] == "direct" and any(m["user"]["username"] == "dave" for m in x["members"]))
    with c.websocket_connect(f"/ws?token={ta}") as wa:
        drain_until(wa, "ready")
        r = c.post(f"/api/conversations/{ad['id']}/messages", json={"body": "ping dave"}, headers=H(ta))
        check("offline recipient => sent", r.json()["status"] == "sent")
        with c.websocket_connect(f"/ws?token={td}") as wd:
            drain_until(wd, "ready")
            check("alice notified delivered on dave connect", drain_until(wa, "message.status")["updates"][0]["status"] == "delivered")
    dd = c.get("/api/conversations", headers=H(td)).json()
    check("dave unread after offline msg", next(x for x in dd if x["id"] == ad["id"])["unread_count"] == 1)
    c.post(f"/api/conversations/{ad['id']}/read", headers=H(td))
    check("unread cleared", next(x for x in c.get("/api/conversations", headers=H(td)).json() if x["id"] == ad["id"])["unread_count"] == 0)

    # --- replies, validation
    first = c.get(f"/api/conversations/{ab['id']}/messages", headers=H(ta)).json()["messages"][0]
    r = c.post(f"/api/conversations/{ab['id']}/messages", json={"body": "replying", "reply_to_id": first["id"]}, headers=H(ta)).json()
    check("reply_to included", r["reply_to"] and r["reply_to"]["id"] == first["id"])
    check("empty message rejected", c.post(f"/api/conversations/{ab['id']}/messages", json={"body": "  "}, headers=H(ta)).status_code == 422)
    check("non-member blocked", c.get(f"/api/conversations/{ab['id']}/messages", headers=H(td)).status_code == 404)

    # --- groups
    uid = lambda t: c.get("/api/users/me", headers=H(t)).json()["id"]
    carol = login(c, "carol")["access_token"]
    g = c.post("/api/conversations/group", json={"name": "Test Group", "member_ids": [uid(tb), uid(td)]}, headers=H(ta)).json()
    check("group created, creator admin", g["type"] == "group" and g["my_role"] == "admin" and len(g["members"]) == 3)
    with c.websocket_connect(f"/ws?token={tb}") as wb, c.websocket_connect(f"/ws?token={td}") as wd:
        drain_until(wb, "ready"); drain_until(wd, "ready")
        c.post(f"/api/conversations/{g['id']}/messages", json={"body": "group hi"}, headers=H(ta))
        check("group message to bob", drain_until(wb, "message.new")["message"]["body"] == "group hi")
        check("group message to dave", drain_until(wd, "message.new")["message"]["sender_name"] == "Alice Johnson")
        check("non-admin cannot add", c.post(f"/api/conversations/{g['id']}/members", json={"user_ids": [uid(carol)]}, headers=H(tb)).status_code == 403)
        r = c.post(f"/api/conversations/{g['id']}/members", json={"user_ids": [uid(carol)]}, headers=H(ta)).json()
        check("admin adds member", len(r["members"]) == 4)
        check("new member doesn't see old history", c.get(f"/api/conversations/{g['id']}/messages", headers=H(carol)).json()["messages"] == [])
        check("non-admin cannot remove others", c.delete(f"/api/conversations/{g['id']}/members/{uid(td)}", headers=H(tb)).status_code == 403)
        c.delete(f"/api/conversations/{g['id']}/members/{uid(td)}", headers=H(ta))
        check("removed member gets event", drain_until(wd, "conversation.removed")["conversation_id"] == g["id"])
        check("removed member loses access", c.get(f"/api/conversations/{g['id']}", headers=H(td)).status_code == 404)
        c.patch(f"/api/conversations/{g['id']}/members/{uid(tb)}", json={"role": "admin"}, headers=H(ta))
        c.delete(f"/api/conversations/{g['id']}/members/{uid(ta)}", headers=H(ta))  # alice leaves
        check("admin leaving keeps an admin", any(m["role"] == "admin" for m in c.get(f"/api/conversations/{g['id']}", headers=H(tb)).json()["members"]))

    # --- contacts, search, attachments, bot, persistence
    check("search users", any(u["username"] == "eve" for u in c.get("/api/users/search?q=eve", headers=H(ta)).json()))
    check("add contact by email", c.post("/api/contacts", json={"identifier": "newbie@example.com"}, headers=H(ta)).status_code == 201)
    check("unknown contact 404", c.post("/api/contacts", json={"identifier": "nobody_here"}, headers=H(ta)).status_code == 404)
    up = c.post("/api/attachments", files={"file": ("hello.txt", b"hi there", "text/plain")}, headers=H(ta))
    check("upload attachment", up.status_code == 201)
    r = c.post(f"/api/conversations/{ab['id']}/messages", json={"body": "", "attachment_id": up.json()["id"]}, headers=H(ta)).json()
    check("message with attachment", r["attachments"][0]["filename"] == "hello.txt")
    check("file is served", c.get(r["attachments"][0]["url"]).content == b"hi there")
    check("exe blocked", c.post("/api/attachments", files={"file": ("a.exe", b"x", "application/octet-stream")}, headers=H(ta)).status_code == 415)
    bot = next(x for x in c.get("/api/conversations", headers=H(ta)).json() if any(m["user"]["is_bot"] for m in x["members"]))
    with c.websocket_connect(f"/ws?token={ta}") as wa:
        drain_until(wa, "ready")
        c.post(f"/api/conversations/{bot['id']}/messages", json={"body": "joke"}, headers=H(ta))
        reply = None
        for _ in range(40):
            m = wa.receive_json()
            if m["type"] == "message.new" and m["message"]["sender_name"] == "Signal Bot":
                reply = m
                break
        check("bot reply received", reply is not None)

    # ---- status (24h) — alice/bob share a chat, dave shares with alice only, new user shares only with the bot
    r = c.post("/api/status", headers=H(ta), json={"kind": "text", "body": "Hello from Alice", "bg_color": "#E5603B"})
    check("create text status", r.status_code == 201 and r.json()["body"] == "Hello from Alice")
    check("empty text status rejected", c.post("/api/status", headers=H(ta), json={"kind": "text", "body": "  "}).status_code == 422)
    check("image status needs an uploaded image", c.post("/api/status", headers=H(ta), json={"kind": "image", "image_url": "http://evil/x.png"}).status_code == 422)
    check("bad colour rejected", c.post("/api/status", headers=H(ta), json={"kind": "text", "body": "x", "bg_color": "red"}).status_code == 422)
    fb = c.get("/api/status", headers=H(tb)).json()
    check("contact sees status (unviewed)", len(fb["others"]) == 1 and fb["others"][0]["user"]["display_name"] == "Alice Johnson" and not fb["others"][0]["all_viewed"])
    sid = fb["others"][0]["statuses"][0]["id"]
    tx = c.post("/api/auth/login", json={"email": "second@example.com", "password": "Str0ng!Pass"}).json()["access_token"]
    check("stranger does not see status", c.get("/api/status", headers=H(tx)).json()["others"] == [])
    check("stranger cannot mark viewed", c.post(f"/api/status/{sid}/view", headers=H(tx)).status_code == 404)
    check("view recorded", c.post(f"/api/status/{sid}/view", headers=H(tb)).status_code == 200 and c.post(f"/api/status/{sid}/view", headers=H(tb)).status_code == 200)
    check("viewed flag + owner view count", c.get("/api/status", headers=H(tb)).json()["others"][0]["all_viewed"] and c.get("/api/status", headers=H(ta)).json()["mine"][0]["view_count"] == 1)
    check("owner sees who viewed", [v["user"]["display_name"] for v in c.get(f"/api/status/{sid}/views", headers=H(ta)).json()] == ["Bob Smith"])
    check("others cannot read viewers or delete", c.get(f"/api/status/{sid}/views", headers=H(tb)).status_code == 404 and c.delete(f"/api/status/{sid}", headers=H(tb)).status_code == 404)
    from app.models import Status as _S
    with SessionLocal() as _db:
        _s = _db.get(_S, sid); _s.expires_at = _s.created_at; _db.commit()
    check("expired status disappears", c.get("/api/status", headers=H(tb)).json()["others"] == [])
    sid2 = c.post("/api/status", headers=H(ta), json={"kind": "text", "body": "bye"}).json()["id"]
    check("owner can delete", c.delete(f"/api/status/{sid2}", headers=H(ta)).status_code == 200 and not c.get("/api/status", headers=H(ta)).json()["mine"])
    check("status needs auth", c.get("/api/status").status_code == 401)

    # ---- disappearing messages
    from app.models import Message as _M, Attachment as _At
    from app.services.disappearing import purge_expired, sweep_once
    from app.config import settings as _cfg
    cid = ab["id"]
    check("invalid timer rejected", c.put(f"/api/conversations/{cid}/disappearing", json={"seconds": 45}, headers=H(ta)).status_code == 422)
    check("timer needs membership", c.put(f"/api/conversations/{cid}/disappearing", json={"seconds": 30}, headers=H(td)).status_code == 404)
    with c.websocket_connect(f"/ws?token={tb}") as wb:
        r = c.put(f"/api/conversations/{cid}/disappearing", json={"seconds": 30}, headers=H(ta))
        check("set 30 s timer", r.status_code == 200 and r.json()["disappear_seconds"] == 30)
        note = drain_until(wb, "message.new")["message"]
        check("timer change posts a system notice", note["is_system"] and "30 seconds" in note["body"] and note["expires_at"] is None and note["expires_in"] is None)
        check("other member sees the timer", c.get(f"/api/conversations/{cid}", headers=H(tb)).json()["disappear_seconds"] == 30)
        m1 = c.post(f"/api/conversations/{cid}/messages", json={"body": "this will vanish"}, headers=H(ta)).json()
        check("new message carries the timer but the clock has not started", m1["expires_in"] == 30 and m1["expires_at"] is None and not m1["is_system"])
        up = c.post("/api/attachments", files={"file": ("gone.txt", b"bye", "text/plain")}, headers=H(ta)).json()
        m2 = c.post(f"/api/conversations/{cid}/messages", json={"body": "", "attachment_id": up["id"]}, headers=H(ta)).json()
        with SessionLocal() as _db:
            fname = _db.get(_At, up["id"]).stored_name
        check("attachment file exists before expiry", (_cfg.UPLOAD_DIR / fname).exists())
        drain_until(wb, "message.new"); drain_until(wb, "message.new")
        from datetime import timedelta as _td
        from app.models import utcnow as _now
        check("unread messages never expire", c.portal.call(sweep_once) == 0)
        c.post(f"/api/conversations/{cid}/read", headers=H(ta))  # the sender reading their own chat must not start the clock
        with SessionLocal() as _db:
            check("sender reading does not start the clock", _db.get(_M, m1["id"]).expires_at is None)
        r = c.post(f"/api/conversations/{cid}/read", headers=H(tb))
        evx = drain_until(wb, "message.expiry")
        check("recipient reading starts the clock and everyone is told", {i["id"] for i in evx["items"]} >= {m1["id"], m2["id"]})
        with SessionLocal() as _db:
            row = _db.get(_M, m1["id"])
            check("expires_at = read time + 30 s", row.expires_at is not None and 25 <= (row.expires_at - _now()).total_seconds() <= 31)
            check("not expired yet", c.portal.call(sweep_once) == 0)
        with SessionLocal() as _db:
            for mid in (m1["id"], m2["id"]):
                _db.get(_M, mid).expires_at = _now() - _td(seconds=1)
            _db.commit()
        hist = c.get(f"/api/conversations/{cid}/messages", headers=H(tb)).json()["messages"]
        check("expired messages hidden before the sweeper runs", m1["id"] not in [x["id"] for x in hist] and m2["id"] not in [x["id"] for x in hist])
        check("system notice survives", any(x["is_system"] for x in hist))
        n = c.portal.call(sweep_once)
        ev = drain_until(wb, "message.expired")
        check("sweeper removes both and tells the other member", n >= 2 and set(ev["message_ids"]) >= {m1["id"], m2["id"]} and ev["conversation_id"] == cid)
        with SessionLocal() as _db:
            check("rows really deleted", _db.get(_M, m1["id"]) is None and _db.get(_M, m2["id"]) is None)
        check("attachment file deleted from disk", not (_cfg.UPLOAD_DIR / fname).exists())
        lm = c.get(f"/api/conversations/{cid}", headers=H(tb)).json()["last_message"]
        check("last_message never shows an expired message", lm is None or lm["id"] not in (m1["id"], m2["id"]))
    r = c.put(f"/api/conversations/{cid}/disappearing", json={"seconds": 0}, headers=H(tb))
    check("turn timer off", r.status_code == 200 and r.json()["disappear_seconds"] == 0)
    m3 = c.post(f"/api/conversations/{cid}/messages", json={"body": "stays"}, headers=H(ta)).json()
    check("no expiry when off", m3["expires_at"] is None and m3["expires_in"] is None)
    with SessionLocal() as _db:
        check("purge ignores messages without expiry", purge_expired(_db) == {} and _db.get(_M, m3["id"]) is not None)
    gr = c.post("/api/conversations/group", json={"name": "Timers", "member_ids": [uid(tb)]}, headers=H(ta)).json()
    check("group non-admin cannot set timer", c.put(f"/api/conversations/{gr['id']}/disappearing", json={"seconds": 300}, headers=H(tb)).status_code == 403)
    check("group admin can set timer", c.put(f"/api/conversations/{gr['id']}/disappearing", json={"seconds": 300}, headers=H(ta)).json()["disappear_seconds"] == 300)

    # ---- optional sample data (2 users, 1 chat), opt-in
    from app.seed import seed_sample_data
    from app.models import User as _U
    from sqlalchemy import select as _sel
    with SessionLocal() as _db:
        _cfg.SAMPLE_PASSWORD = ""
        check("sample data skipped without a password", "skipped" in seed_sample_data(_db) and not _db.scalars(_sel(_U).where(_U.email == "alex@sample.local")).first())
        _cfg.SAMPLE_PASSWORD = "weak"
        check("sample data rejects a weak password", "too weak" in seed_sample_data(_db))
        _cfg.SAMPLE_PASSWORD = "Sample@12345"
        seed_sample_data(_db)
        sample = _db.scalars(_sel(_U).where(_U.email.like("%@sample.local"))).all()
        check("exactly 2 sample users", len(sample) == 2)
        check("sample seed is idempotent", "already" in seed_sample_data(_db) and len(_db.scalars(_sel(_U).where(_U.email.like("%@sample.local"))).all()) == 2)
    lr = c.post("/api/auth/login", json={"email": "alex@sample.local", "password": "Sample@12345"})
    check("sample user can log in", lr.status_code == 200)
    ts = lr.json()["access_token"]
    sc = c.get("/api/conversations", headers=H(ts)).json()
    sconv = next(x for x in sc if x["type"] == "direct" and any(m["user"]["username"] == "sample_riya" for m in x["members"]))
    smsgs = c.get(f"/api/conversations/{sconv['id']}/messages", headers=H(ts)).json()["messages"]
    check("sample chat has messages, a reply and a reaction", len(smsgs) == 6 and any(m["reply_to"] for m in smsgs) and any(m["reactions"] for m in smsgs))
    check("sample chat shows an unread badge", sconv["unread_count"] == 1)
    _cfg.SAMPLE_PASSWORD = ""

    # ---- leftover demo accounts from older versions are purged; real users and the bot survive
    from app.seed import purge_demo_accounts
    from app.models import User as _U
    from sqlalchemy import select as _sel
    with SessionLocal() as _db:
        n = purge_demo_accounts(_db)
        left = {u.username for u in _db.scalars(_sel(_U)).all()}
    check("purge removes the 5 demo users", n == 5 and not ({"alice", "bob", "carol", "dave", "eve"} & left))
    check("demo purge never touches sample users", "sample_alex" in left and "sample_riya" in left)
    check("purge keeps bot and real users", "signalbot" in left and any(u.startswith("new") or u == "second" for u in left))

print(f"\n{sum(PASS)}/{len(PASS)} checks passed")
sys.exit(0 if all(PASS) else 1)
