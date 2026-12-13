"""Message requests, blocking and status privacy: the 12 scenarios from the brief.
Run:  python tests/test_requests_privacy.py        (phase 2 re-runs in a NEW process to prove data survives a restart)"""
import os
import subprocess
import sys
import tempfile

PHASE = sys.argv[1] if len(sys.argv) > 1 else "1"
tmp = os.environ.get("RP_TMP") or tempfile.mkdtemp()
os.environ.update(JWT_SECRET="test-secret-" + "x" * 40, DATABASE_URL=os.environ.get("TEST_DATABASE_URL") or f"sqlite:///{tmp}/rp.db", UPLOAD_DIR=f"{tmp}/uploads",
                  STATUS_MEDIA_DIR=f"{tmp}/status_media")
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402

from app.config import settings  # noqa: E402
from app.database import SessionLocal  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Status, User, utcnow  # noqa: E402
from app.utils.passwords import hash_password  # noqa: E402

PASS = []
PW = "Test@12345"


def check(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name, extra if not cond else "")
    PASS.append(bool(cond))


def H(t):
    return {"Authorization": f"Bearer {t}"}


def make_user(name):
    with SessionLocal() as db:
        db.add(User(username=name, email=f"{name}@t.local", password_hash=hash_password(PW), email_verified=True,
                    display_name=name.title()))
        db.commit()


def login(c, name):
    r = c.post("/api/auth/login", json={"email": f"{name}@t.local", "password": PW})
    assert r.status_code == 200, r.text
    d = r.json()
    return d["access_token"], d["user"]["id"]


def events_until_pong(ws):
    ws.send_json({"type": "ping"})
    seen = []
    while True:
        m = ws.receive_json()
        if m["type"] == "pong":
            return seen
        seen.append(m)


def send(c, tok, conv_id, text):
    return c.post(f"/api/conversations/{conv_id}/messages", json={"body": text}, headers=H(tok))


def direct(c, tok, other_id):
    return c.post("/api/conversations/direct", json={"user_id": other_id}, headers=H(tok)).json()["id"]


def feed_authors(c, tok):
    return [g["user"]["username"] for g in c.get("/api/status", headers=H(tok)).json()["others"]]


if PHASE == "1":
    with TestClient(app) as c:
        for n in ("ann", "bob", "cat", "dan"):
            make_user(n)
        ta, a = login(c, "ann"); tb, b = login(c, "bob"); tc, cc = login(c, "cat"); td, d = login(c, "dan")

        # ---- 1-2: first message creates a request that B sees; nobody is auto-added to contacts
        conv = direct(c, ta, b)
        with c.websocket_connect(f"/ws?token={tb}") as wb:
            r = send(c, ta, conv, "Hi B, it's A")
            check("1. A sends B a first message", r.status_code == 201)
            ev = events_until_pong(wb)
            check("2. B is pushed the new message live", any(e["type"] == "message.new" for e in ev))
        reqs = c.get("/api/requests", headers=H(tb)).json()
        check("2. B has one pending request with sender name and preview", len(reqs) == 1 and reqs[0]["sender"]["display_name"] == "Ann" and reqs[0]["preview"] == "Hi B, it's A" and "email" not in reqs[0]["sender"])
        bconv = next(x for x in c.get("/api/conversations", headers=H(tb)).json() if x["id"] == conv)
        check("2. conversation carries the incoming-request flag", bconv["request"] and bconv["request"]["incoming"] and bconv["request"]["status"] == "pending")
        aconv = c.get(f"/api/conversations/{conv}", headers=H(ta)).json()
        check("2. sender sees a plain 'pending' state, not the receiver's side", aconv["request"] == {**aconv["request"], "incoming": False})
        check("2. unknown sender is NOT added to B's contacts", c.get("/api/contacts", headers=H(tb)).json() == [])
        check("   B cannot reply before deciding", send(c, tb, conv, "hello?").status_code == 403)
        check("   B's read receipt is not sent while undecided", c.post(f"/api/conversations/{conv}/read", headers=H(tb)).json()["marked"] == 0)
        for i in range(4):
            send(c, ta, conv, f"more {i}")
        check("   a sixth unanswered message is refused (anti-spam)", send(c, ta, conv, "spam").status_code == 403)
        check("   other users cannot touch B's request", c.post(f"/api/requests/{reqs[0]['id']}/accept", headers=H(tc)).status_code == 404 and c.delete(f"/api/requests/{reqs[0]['id']}", headers=H(ta)).status_code == 404)
        check("   unauthenticated request list rejected", c.get("/api/requests").status_code == 401)

        # ---- 3: accept
        r = c.post(f"/api/requests/{reqs[0]['id']}/accept", headers=H(tb))
        check("3. B accepts", r.status_code == 200 and r.json()["request"] is None)
        check("3. request is gone from B's requests", c.get("/api/requests", headers=H(tb)).json() == [])
        check("3. both users can chat two-way", send(c, tb, conv, "Hey A!").status_code == 201 and send(c, ta, conv, "great").status_code == 201)
        check("3. accepting twice is harmless", c.post(f"/api/requests/{reqs[0]['id']}/accept", headers=H(tb)).status_code == 200)

        # ---- 4: block after accept (silent)
        r = c.post("/api/blocks", json={"user_id": a}, headers=H(tb))
        check("4. B blocks A", r.status_code == 201 and [x["user"]["username"] for x in c.get("/api/blocks", headers=H(tb)).json()] == ["ann"])
        check("   blocking twice does not duplicate", c.post("/api/blocks", json={"user_id": a}, headers=H(tb)).status_code == 201 and len(c.get("/api/blocks", headers=H(tb)).json()) == 1)
        before = len(c.get(f"/api/conversations/{conv}/messages", headers=H(tb)).json()["messages"])
        unread_before = c.get(f"/api/conversations/{conv}", headers=H(tb)).json()["unread_count"]
        with c.websocket_connect(f"/ws?token={tb}") as wb:
            r = send(c, ta, conv, "are you there?")
            check("4. blocked A's send looks normal to A (no notification)", r.status_code == 201 and r.json()["status"] == "sent")
            ev = events_until_pong(wb)
            check("4. nothing is pushed to B", not any(e["type"] == "message.new" for e in ev))
        after = c.get(f"/api/conversations/{conv}/messages", headers=H(tb)).json()["messages"]
        check("4. B never sees the blocked message and it is not unread", len(after) == before and c.get(f"/api/conversations/{conv}", headers=H(tb)).json()["unread_count"] == unread_before)
        check("4. A cannot tell: conversation shows no block info", "blocked_by_me" in aconv and c.get(f"/api/conversations/{conv}", headers=H(ta)).json()["blocked_by_me"] is False)
        check("4. B cannot send to someone B blocked", send(c, tb, conv, "hi").status_code == 403)
        mid = next(m["id"] for m in c.get(f"/api/conversations/{conv}/messages", headers=H(tb)).json()["messages"] if m["sender_id"] == b)
        rr = c.put(f"/api/messages/{mid}/reaction", json={"emoji": "👍"}, headers=H(ta))
        check("4. blocked A's reaction is silently ignored", rr.status_code == 200 and rr.json()["reactions"] == [])
        with c.websocket_connect(f"/ws?token={tb}") as wb, c.websocket_connect(f"/ws?token={ta}") as wa:
            wa.send_json({"type": "typing", "conversation_id": conv, "is_typing": True})
            check("   blocked A's typing never reaches B", not any(e["type"] == "typing" for e in events_until_pong(wb)))
        check("   blocking yourself rejected", c.post("/api/blocks", json={"user_id": b}, headers=H(tb)).status_code == 422)
        check("   blocking an unknown id is a 404", c.post("/api/blocks", json={"user_id": 99999}, headers=H(tb)).status_code == 404)

        # ---- block straight from a request, then the sender keeps trying
        convd = direct(c, td, b)
        send(c, td, convd, "psst")
        rid = c.get("/api/requests", headers=H(tb)).json()[0]["id"]
        check("4. B blocks D from the request", c.post(f"/api/requests/{rid}/block", headers=H(tb)).status_code == 200)
        check("4. request and chat vanish for B", c.get("/api/requests", headers=H(tb)).json() == [] and all(x["id"] != convd for x in c.get("/api/conversations", headers=H(tb)).json()) and c.get(f"/api/conversations/{convd}", headers=H(tb)).status_code == 404)
        for i in range(8):  # more than the anti-spam cap: a blocked sender is never throttled, so it reveals nothing
            r = send(c, td, convd, f"please {i}")
        check("4. D keeps getting normal 201s (not told)", r.status_code == 201)
        check("4. D's attempts never reopen the request", c.get("/api/requests", headers=H(tb)).json() == [])

        # ---- 5: unblock
        check("5. B unblocks A", c.delete(f"/api/blocks/{a}", headers=H(tb)).status_code == 200 and all(x["user"]["username"] != "ann" for x in c.get("/api/blocks", headers=H(tb)).json()))
        check("5. unblocking again is harmless", c.delete(f"/api/blocks/{a}", headers=H(tb)).status_code == 200)
        check("5. two-way messaging works again", send(c, tb, conv, "welcome back").status_code == 201 and send(c, ta, conv, "thanks").status_code == 201)
        texts = [m["body"] for m in c.get(f"/api/conversations/{conv}/messages", headers=H(tb)).json()["messages"]]
        check("5. messages sent while blocked stay hidden", "are you there?" not in texts and "thanks" in texts)

        # ---- delete / dismiss a request, no auto-accept
        convc = direct(c, tc, b)
        send(c, tc, convc, "hello from C")
        rid = c.get("/api/requests", headers=H(tb)).json()[0]["id"]
        check("   B deletes C's request", c.delete(f"/api/requests/{rid}", headers=H(tb)).status_code == 200 and c.get("/api/requests", headers=H(tb)).json() == [])
        check("   a deleted request is not accepted and B cannot reach it", c.post(f"/api/requests/{rid}/accept", headers=H(tb)).status_code == 404 and c.get(f"/api/conversations/{convc}", headers=H(tb)).status_code == 404)

        # ---- status privacy. C is the poster; A and B are C's contacts.
        for u in ("ann", "bob"):
            check(f"   C saves {u} as a contact", c.post("/api/contacts", json={"identifier": u}, headers=H(tc)).status_code == 201)
        s1 = c.post("/api/status", json={"kind": "text", "body": "C's first status", "bg_color": "#3A76F0"}, headers=H(tc)).json()
        check("6. C posts a status visible to all contacts", feed_authors(c, ta) == ["cat"] and feed_authors(c, tb) == ["cat"])
        up = c.post("/api/status/media", files={"file": ("pic.png", b"\x89PNG-data-bytes", "image/png")}, headers=H(tc))
        check("   photo upload accepted and kept OUT of the public folder", up.status_code == 201 and not (settings.UPLOAD_DIR / up.json()["media"]).exists() and (settings.STATUS_MEDIA_DIR / up.json()["media"]).exists())
        check("   exe / wrong type rejected", c.post("/api/status/media", files={"file": ("x.exe", b"x", "application/octet-stream")}, headers=H(tc)).status_code == 415 and c.post("/api/status/media", files={"file": ("x.png", b"x", "video/mp4")}, headers=H(tc)).status_code == 415)
        s2 = c.post("/api/status", json={"kind": "image", "media": up.json()["media"], "body": "photo"}, headers=H(tc)).json()
        vid = c.post("/api/status/media", files={"file": ("clip.mp4", b"\x00\x00\x00 ftypmp42", "video/mp4")}, headers=H(tc)).json()
        s3 = c.post("/api/status", json={"kind": "video", "media": vid["media"]}, headers=H(tc)).json()
        check("   video status posted; kind mismatch and reuse refused", s3["kind"] == "video" and c.post("/api/status", json={"kind": "image", "media": vid["media"]}, headers=H(tc)).status_code == 422 and c.post("/api/status", json={"kind": "video", "media": vid["media"]}, headers=H(tc)).status_code == 422)
        check("   C sees own statuses", len(c.get("/api/status", headers=H(tc)).json()["mine"]) == 3)
        mb = c.get(f"/api/status/{s2['id']}/media", headers=H(tb))
        check("   B can fetch the photo bytes", mb.status_code == 200 and mb.content == b"\x89PNG-data-bytes" and "no-store" in mb.headers["cache-control"])
        check("   media needs a login", c.get(f"/api/status/{s2['id']}/media").status_code == 401)

        # 7-8: hide from A
        r = c.put("/api/status/privacy", json={"mode": "except", "except_ids": [a]}, headers=H(tc))
        check("7. C hides status from A (All contacts except A)", r.status_code == 200 and r.json()["mode"] == "except" and r.json()["except_ids"] == [a])
        check("8. A no longer sees C's status (existing ones too, immediately)", feed_authors(c, ta) == [] and feed_authors(c, tb) == ["cat"])
        check("8. A cannot mark it viewed", c.post(f"/api/status/{s1['id']}/view", headers=H(ta)).status_code == 404)
        check("8. A cannot fetch the photo or video through the API", c.get(f"/api/status/{s2['id']}/media", headers=H(ta)).status_code == 404 and c.get(f"/api/status/{s3['id']}/media", headers=H(ta)).status_code == 404)
        check("8. A cannot guess the file in the public folder", c.get(f"/uploads/{up.json()['media']}").status_code == 404)
        check("8. hidden and non-existent look identical to A", c.get("/api/status/999999/media", headers=H(ta)).json() == c.get(f"/api/status/{s2['id']}/media", headers=H(ta)).json())
        check("   A cannot read C's viewers or C's privacy lists", c.get(f"/api/status/{s1['id']}/views", headers=H(ta)).status_code == 404 and c.get("/api/status/privacy", headers=H(ta)).json()["except_ids"] == [] and c.get("/api/status/privacy", headers=H(ta)).json()["mode"] == "contacts")
        c.post(f"/api/status/{s1['id']}/view", headers=H(tb))
        check("   C sees who viewed; the hidden person is absent", [v["user"]["username"] for v in c.get(f"/api/status/{s1['id']}/views", headers=H(tc)).json()] == ["bob"])
        # 9-10: only share with B
        r = c.put("/api/status/privacy", json={"mode": "only", "only_ids": [b]}, headers=H(tc))
        check("9. C switches to Only share with B", r.status_code == 200 and r.json()["mode"] == "only" and r.json()["only_ids"] == [b])
        check("10. only B can see it", feed_authors(c, tb) == ["cat"] and feed_authors(c, ta) == [] and feed_authors(c, td) == [] and c.get(f"/api/status/{s2['id']}/media", headers=H(tb)).status_code == 200 and c.get(f"/api/status/{s2['id']}/media", headers=H(td)).status_code == 404)
        r = c.put("/api/status/privacy", json={"mode": "nobody"}, headers=H(tc))
        check("   Nobody hides it from everyone", r.status_code == 200 and feed_authors(c, tb) == [] and feed_authors(c, ta) == [] and len(c.get("/api/status", headers=H(tc)).json()["mine"]) == 3)
        check("   privacy validation", c.put("/api/status/privacy", json={"mode": "wat"}, headers=H(tc)).status_code == 422 and c.put("/api/status/privacy", json={"mode": "only", "only_ids": []}, headers=H(tc)).status_code == 422 and c.put("/api/status/privacy", json={"mode": "except", "except_ids": [d]}, headers=H(tc)).status_code == 422)
        check("   a person who is not my contact cannot be picked, and privacy needs auth", c.put("/api/status/privacy", json={"mode": "except", "except_ids": [99999]}, headers=H(tc)).status_code == 422 and c.get("/api/status/privacy").status_code == 401)
        # back to a state to persist across the restart: only B
        c.put("/api/status/privacy", json={"mode": "only", "only_ids": [b]}, headers=H(tc))
        # blocked users never see each other's statuses
        c.post("/api/blocks", json={"user_id": b}, headers=H(tc))
        check("   a user blocked by the author loses access", feed_authors(c, tb) == [])
        c.delete(f"/api/blocks/{b}", headers=H(tc))
        check("   unblocking restores access", feed_authors(c, tb) == ["cat"])

        # ---- 11: expiry
        from app.services.statuses import purge_expired_statuses
        name = s2["media_url"]
        with SessionLocal() as db:
            for sid in (s2["id"], s3["id"]):
                st = db.get(Status, sid); st.expires_at = utcnow()
            db.commit()
        check("11. expired statuses vanish from the feed and media endpoint", len(c.get("/api/status", headers=H(tc)).json()["mine"]) == 1 and c.get(f"/api/status/{s2['id']}/media", headers=H(tb)).status_code == 404)
        with SessionLocal() as db:
            n = purge_expired_statuses(db)
        left = list(settings.STATUS_MEDIA_DIR.iterdir())
        check("11. cleanup deletes the rows and the files", n == 2 and left == [])
        st_new = c.post("/api/status", json={"kind": "text", "body": "lifetime"}, headers=H(tc)).json()
        from datetime import datetime as _dt
        life = (_dt.fromisoformat(st_new["expires_at"].rstrip("Z")) - _dt.fromisoformat(st_new["created_at"].rstrip("Z"))).total_seconds()
        check("11. a new status lives exactly 24 hours", life == 24 * 3600)
        c.delete(f"/api/status/{st_new['id']}", headers=H(tc))

    # ---- 12: restart (new process) and verify everything persisted
    env = {**os.environ, "RP_TMP": tmp}
    p = subprocess.run([sys.executable, __file__, "2"], env=env, capture_output=True, text=True)
    print(p.stdout.strip())
    check("12. phase 2 (fresh process, fresh logins) passed", p.returncode == 0, p.stderr[-400:])
else:
    with TestClient(app) as c:  # a brand-new process = a restarted backend
        ta, a = login(c, "ann"); tb, b = login(c, "bob"); tc, cc = login(c, "cat"); td, d = login(c, "dan")
        check("12. after restart + new login: accepted chat still two-way", send(c, tb, direct(c, tb, a), "after restart").status_code == 201)
        check("12. blocks persisted (D still blocked by B)", [x["user"]["username"] for x in c.get("/api/blocks", headers=H(tb)).json()] == ["dan"])
        check("12. blocked D still cannot reach B", c.get("/api/requests", headers=H(tb)).json() == [])
        check("12. privacy setting persisted", c.get("/api/status/privacy", headers=H(tc)).json()["mode"] == "only" and c.get("/api/status/privacy", headers=H(tc)).json()["only_ids"] == [b])
        check("12. status still visible only to B", feed_authors(c, tb) == ["cat"] and feed_authors(c, ta) == [] and feed_authors(c, td) == [])
        check("12. C still sees own status", len(c.get("/api/status", headers=H(tc)).json()["mine"]) == 1)

print(f"{sum(PASS)}/{len(PASS)} checks passed")
sys.exit(0 if all(PASS) else 1)
