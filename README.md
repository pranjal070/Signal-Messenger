<div align="center">

# 💬 Signal Messenger Clone — Private Real-Time Chat Platform

### *Say hello to privacy. Fast one-to-one and group messaging with requests, blocking and status privacy.*

![Project](https://img.shields.io/badge/PROJECT-SIGNAL_MESSENGER_CLONE-555555?style=for-the-badge)
![Round](https://img.shields.io/badge/ARCFRONT-ROUND_2_ASSIGNMENT-2C6BED?style=for-the-badge)
![Tests](https://img.shields.io/badge/TESTS-203_CHECKS_PASSING-2EA44F?style=for-the-badge)

![Frontend](https://img.shields.io/badge/FRONTEND-NEXT.JS_14_·_TYPESCRIPT_·_TAILWIND-000000?style=for-the-badge)
![Backend](https://img.shields.io/badge/BACKEND-FASTAPI_·_SQLALCHEMY_·_POSTGRES-009688?style=for-the-badge)
![Realtime](https://img.shields.io/badge/REAL--TIME-WEBSOCKETS-F5A623?style=for-the-badge)

**Made by Pranjal Thakur** · [GitHub Repository](https://github.com/pranjal070/Signal-Messenger)

</div>

---

## Overview

**Signal Messenger Clone** is a full-stack, Signal-inspired messaging app with **real-time one-to-one and group chat**, **email-OTP verified accounts**, **disappearing messages that start counting when read**, **message requests with silent blocking**, and **24-hour status updates with per-contact privacy**.

It was built for the Arcfront (Scaler AI Labs) round-2 assignment: a production-quality messenger with a Next.js frontend, a FastAPI backend, SQLite or Postgres storage and WebSockets, plus the bonus items (attachments, reactions, replies, disappearing messages, dark mode, responsive design and keyboard shortcuts).

> Independent demo project with original code, not affiliated with Signal Foundation. Messages are stored in the database (SQLite locally, Postgres when hosted) and are **not** end-to-end encrypted.
> **Live link:** https://signal-messenger-seven.vercel.app (free hosting: the first request after idle can take about 50 seconds to wake the server)

---

## ✨ Feature Highlights

| Area | What works |
|---|---|
| 🔐 **Auth** | Email + **real emailed OTP** (5 min expiry, resend cooldown, attempt limit), **bcrypt** passwords, JWT sessions, forgot / reset password, logout revokes the token |
| 💬 **Chat** | Real-time 1:1 and group chat, typing indicators, sent / delivered / read receipts, replies, emoji reactions, image and file attachments, delete for everyone, infinite history, reconnect and resync |
| 👥 **Groups** | Name, photo, description, admin roles, add / remove / leave, members only see messages from after they joined |
| ⏳ **Disappearing messages** | Per-chat timer (30 s to 1 week). Like Signal, the clock starts **when the message is read**. A sweeper deletes expired messages and their files |
| 📨 **Message requests** | A first message from a stranger lands in a **Requests** inbox with **Accept / Delete / Block**. Nothing reaches your chat list until you accept |
| 🚫 **Silent blocking** | The blocked person is never told. Their messages, typing and reactions are hidden, and they cannot see your status. Manage under Settings → Privacy |
| 🟢 **Status** | 24-hour **text, photo and video** updates with a full-screen story viewer and viewer list |
| 🛡️ **Status privacy** | *All contacts · All except… · Only share with… · Nobody*, saved per user and **enforced on the server** |
| 🎨 **UI** | Signal-style design, dark mode, desktop / tablet / phone layouts, keyboard shortcuts (press `?`) |
| 🧪 **Sample data** | Optional 2 users with a ready-made chat so reviewers can try it at once |

*Not implemented (clearly labelled "Coming soon" in the UI): voice and video calls, linked devices, push notifications.*

---

## 🧰 Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | Next.js 14 (App Router), TypeScript, Tailwind CSS, lucide-react |
| **Backend** | Python, FastAPI, SQLAlchemy 2, PyJWT, bcrypt |
| **Database** | SQLite locally (WAL mode, foreign keys enforced) or hosted Postgres (Neon) via `DATABASE_URL`, with safe automatic migrations |
| **Real-time** | Native WebSockets (FastAPI / Starlette) |
| **Email** | Gmail SMTP (`smtplib`, App Password) or Brevo HTTPS API for hosts that block SMTP |
| **Testing** | Python smoke and scenario tests, Playwright browser checks |

---

## 📁 Repository Structure

```
signal-clone/
├── backend/
│   ├── app/
│   │   ├── main.py                  # App factory, CORS, routers, startup seeding, background sweeper
│   │   ├── config.py                # Env-driven settings (JWT secret is required, never hardcoded)
│   │   ├── database.py              # Engine, sessions, FK + WAL pragmas, ensure_schema() migrations
│   │   ├── seed.py                  # Signal Bot + optional 2-user sample data
│   │   ├── models/                  # SQLAlchemy models (users, messages, requests, blocks, status…)
│   │   ├── schemas/                 # Pydantic request validation
│   │   ├── routers/                 # auth, users, contacts, conversations, messages,
│   │   │                            #   attachments, requests, status, ws
│   │   ├── services/
│   │   │   ├── chat.py              # Messages, receipts, unread counts, read-triggered expiry
│   │   │   ├── relations.py         # Message requests, blocking, silent-block rules
│   │   │   ├── privacy.py           # Status privacy engine (who may see what)
│   │   │   ├── statuses.py          # 24 h status purge + private media cleanup
│   │   │   ├── disappearing.py      # Sweeper: deletes expired messages and files
│   │   │   ├── mailer.py / otp.py   # SMTP + HTML email, OTP lifecycle
│   │   ├── websocket/               # Connection manager (presence, fan-out)
│   │   └── utils/                   # JWT + auth dependency, bcrypt + password policy
│   ├── tests/
│   │   ├── smoke_test.py            # 132 checks: auth, chat, groups, receipts, WebSocket, timers
│   │   └── test_requests_privacy.py # 64 checks: requests, blocking, status privacy (12 scenarios)
│   └── requirements.txt
│
├── frontend/
│   ├── app/                         # Routes: /login, /chat, /settings
│   ├── components/                  # Sidebar, ChatPanel, MessageBubble, Composer, RequestBar,
│   │                                #   StatusViewer, StatusPrivacySettings, BlockedUsers…
│   ├── hooks/                       # useAuth, useChat (state + socket), useTheme, useToast
│   ├── services/                    # api.ts (REST), socket.ts (reconnecting WS), format.ts
│   └── types/  styles/  public/
│
├── render.yaml                      # Render blueprint for the API
└── README.md
```

---

## 🚀 Run Locally

**1. Backend** (port 8000)
```bash
cd backend
python -m venv venv && venv\Scripts\activate        # macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
copy .env.example .env                               # macOS/Linux: cp .env.example .env
uvicorn app.main:app --reload --port 8000
```
Fill in `backend/.env` before starting. Two values are required:
1. `JWT_SECRET`, at least 32 characters: `python -c "import secrets; print(secrets.token_urlsafe(48))"`
2. `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` so OTP emails can be sent. Use a Gmail **App Password** (Google Account → Security → 2-Step Verification → App passwords), never your normal password. (Or set `BREVO_API_KEY` instead, see Deployment.)

**2. Frontend** (port 3000)
```bash
cd frontend
npm install
copy .env.example .env.local                         # points at http://localhost:8000
npm run dev
```

**3. Try it.** Register two accounts (one normal window, one private window) and chat. Or set `SEED_SAMPLE_DATA=true` and `SAMPLE_PASSWORD=<your own>` in `backend/.env` to get `alex@sample.local` and `riya@sample.local`.

---

## ⚙️ Environment Variables

**Backend (`backend/.env`)**, see `.env.example` for every option

| Variable | Purpose |
|---|---|
| `JWT_SECRET` | **Required.** JWT signing and OTP hashing key. The app refuses to start without it |
| `ENV` | `development` or `production` |
| `SMTP_USER` · `SMTP_PASSWORD` · `MAIL_FROM` | Gmail address, app password and sender name |
| `BREVO_API_KEY` | Optional. Sends email over HTTPS instead of SMTP (used on Render free) |
| `DATABASE_URL` | SQLite by default; set a Postgres URL (e.g. Neon) for hosted, persistent data |
| `UPLOAD_DIR` · `STATUS_MEDIA_DIR` | Where uploaded files are stored |
| `CORS_ORIGINS` | Allowed frontend origins |
| `ADMIN_NOTIFICATION_EMAIL` | Private address emailed on each new registration (blank = off) |
| `SEED_SAMPLE_DATA` · `SAMPLE_PASSWORD` | Opt-in sample users |

**Frontend (`frontend/.env.local`)**: `NEXT_PUBLIC_API_URL=http://localhost:8000` and `NEXT_PUBLIC_WS_URL=ws://localhost:8000/ws` (use `https://` and `wss://` in production).

> 🔒 Real `.env` files are git-ignored. Only the blank `.env.example` files are committed.

---

## 🏗️ How It Works

```
Browser A ── REST POST /messages ──▶ FastAPI ──▶ database (message + one receipt per recipient)
                                        └──▶ WebSocket manager ── "message.new" ──▶ Browser B
Browser B ── REST POST /read ───────▶ FastAPI ──▶ database ── "message.status" ──▶ Browser A (ticks turn to read)
                                        └──▶ starts the disappearing-message clock ── "message.expiry" ──▶ both
```

- **Writes use REST** (validated, authorised, idempotent through `client_id`); **fan-out uses WebSocket**.
- The client reconnects with backoff, sends a heartbeat and re-syncs after every reconnect.
- Direct chats are unique per user pair. Unread counts come from per-recipient receipts.
- **Message requests:** the first message in a new direct chat creates a request for the receiver. A silent block stores the sender's messages but hides them from the blocker.
- **Status privacy** is checked on every read (feed, view and media), so an excluded user gets the same 404 as for a missing status.

**Main endpoints** (JWT-protected except `/auth/*`): `/auth/*` · `/users` · `/contacts` · `/conversations` (messages, members, read, disappearing timer) · `/messages` (delete, reactions) · `/attachments` · `/requests` · `/blocks` · `/status` (feed, media, privacy, views) · `/health`. Interactive docs at `http://localhost:8000/docs`.

---

## 🔐 Security

- **OTP:** 6 digits from a CSPRNG, emailed to the typed address, 5 minute expiry, single use, 5 wrong attempts destroy it, plus a resend cooldown and per-email send cap. No hardcoded or dummy codes, and OTPs are never logged in production.
- **Passwords:** bcrypt only, with strength rules. Login errors are generic and 5 failures lock the email for 15 minutes.
- **JWT:** secret from the environment, 7-day expiry, revocable on logout, all sessions invalidated on password reset.
- **Privacy:** emails are never shown to other users. Status media is stored in a private folder and served only to authorised viewers. Blocks and status privacy are enforced on the backend, so the API cannot be used to bypass them.
- **Secrets:** nothing sensitive is in the repo. The admin email lives only in `backend/.env` and is never sent to the frontend.

---

## 🧪 Testing

```bash
cd backend
python tests/smoke_test.py                  # 132 checks: auth, chat, groups, receipts, WebSocket, disappearing messages
python tests/test_requests_privacy.py       # 64 checks: message requests, blocking, status privacy, restart persistence
python tests/test_email_api.py              # 7 checks: HTTPS email transport
cd ../frontend && npx tsc --noEmit && npm run build
```

### Quick manual test of the new privacy features
1. **Request:** log in as A and B. A → New message → search B → profile → **Message** → send. B sees it under **Requests**.
2. **Accept:** B opens it, taps **Accept**, and both can chat.
3. **Block:** B → chat info → **Block A**. A keeps sending with no error and B sees nothing. Undo it in Settings → Privacy → Blocked users.
4. **Status privacy:** A posts a status. In Settings → Privacy, A picks *All contacts except…*, ticks B and saves. B no longer sees it.

---

## ☁️ Deployment

Prepared but **not yet deployed**. No live URL is claimed.

- **Backend → Render (free):** New → Blueprint → select this repo (`render.yaml`). Set `DATABASE_URL` (a free [Neon](https://neon.tech) Postgres connection string), `BREVO_API_KEY`, `MAIL_FROM`, `ADMIN_NOTIFICATION_EMAIL` and `SAMPLE_PASSWORD` in the dashboard; `JWT_SECRET` is generated. Render's free plan blocks SMTP, so OTP emails go through [Brevo](https://www.brevo.com)'s HTTPS API (free tier, `MAIL_FROM` must be a verified sender). Accounts, chats and messages live in Neon, so they survive restarts and sleep. The free plan has no disk, so uploaded files (attachments, avatars, status photos) are kept in `/tmp` and are lost on restart; for those, and for Gmail SMTP, use `render.paid.yaml` (Starter plan with a disk). Keep **one instance**, because the WebSocket registry is in memory.
- **Frontend → Vercel:** import the repo, set Root Directory to `frontend`, add `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL`, then put the Vercel URL into the backend's `CORS_ORIGINS`.

---

## ⚠️ Limitations

- Not end-to-end encrypted. The in-memory WebSocket registry means a single backend process (Redis pub/sub is the next step to scale). On the free hosting, uploaded files are not persisted.
- Login lockout is in memory and resets on restart. There is no per-IP rate limiting.
- Voice and video calls are placeholders, so blocking does not affect calls yet (the block rules live in one helper, `services/relations.py`, ready for calls to reuse).
- Uploaded files are served by unguessable URL, with no virus scanning.

---

<div align="center">

**Made with ❤️ by Pranjal Thakur**

[GitHub](https://github.com/pranjal070) · [Repository](https://github.com/pranjal070/Signal-Messenger)

</div>
