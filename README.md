# Signal Messenger Clone

A real-time, Signal-inspired messenger built with **Next.js 14 + FastAPI + SQLite + WebSockets**.

**Made by Pranjal Thakur** · [GitHub](https://github.com/pranjal070/Signal-Messenger)

> Independent demo project with original code, not affiliated with Signal Foundation. Messages are stored in SQLite and are **not** end-to-end encrypted.
> Live link: _add after deploying_ (see [Deployment](#deployment)).

## Features

| Area | Highlights |
|---|---|
| **Auth** | Email + real emailed OTP (5 min expiry, resend cooldown, attempt limit), bcrypt passwords, JWT sessions, forgot/reset password, logout revokes the token |
| **Chat** | 1:1 and group chats in real time, typing indicators, sent / delivered / read receipts, replies, emoji reactions, image and file attachments, delete for everyone, history pagination, reconnect and resync |
| **Groups** | Name, photo, description, admins, add / remove / leave, per-member join history |
| **Disappearing messages** | Per-chat timer (30 s to 1 week) that starts **when the message is read**, like Signal. A background sweeper deletes expired messages and files |
| **Message requests** | First message from a stranger lands in a **Requests** inbox with Accept / Delete / Block |
| **Blocking** | Silent: the blocked person is never told, messages are hidden, status is hidden. Manage in Settings → Privacy |
| **Status** | 24-hour text, photo and video updates with **status privacy**: all contacts, all except…, only share with…, nobody. Enforced on the server |
| **UI** | Signal-style design, dark mode, responsive (desktop, tablet, phone), keyboard shortcuts (press `?`) |
| **Sample data** | Optional 2 users with a ready-made chat for reviewers |

Not implemented (labelled "Coming soon" in the UI): voice and video calls, linked devices, push notifications.

## Tech stack

- **Frontend:** Next.js 14 (App Router), TypeScript, Tailwind CSS, lucide-react
- **Backend:** Python, FastAPI, SQLAlchemy 2, SQLite (WAL), PyJWT, bcrypt, Gmail SMTP
- **Real time:** native WebSockets

```
signal-clone/
├── backend/app/     routers · services · models · schemas · websocket · utils
├── backend/tests/   smoke_test.py (132 checks) · test_requests_privacy.py (64 checks)
├── frontend/        app · components · hooks · services · types · styles
└── render.yaml      Render blueprint for the API
```

## Run locally

**Backend** (port 8000)
```bash
cd backend
python -m venv venv && venv\Scripts\activate        # macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
copy .env.example .env                               # macOS/Linux: cp .env.example .env
uvicorn app.main:app --reload --port 8000
```
Edit `backend/.env` first. Two values are required:
1. `JWT_SECRET`, at least 32 characters: `python -c "import secrets; print(secrets.token_urlsafe(48))"`
2. `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` so OTP emails can be sent. Use a Gmail **App Password** (Google Account → Security → 2-Step Verification → App passwords), never your normal password.

**Frontend** (port 3000)
```bash
cd frontend
npm install
copy .env.example .env.local                         # points at http://localhost:8000
npm run dev
```

**Try it:** register two accounts (one normal window, one private window) and chat. Or set `SEED_SAMPLE_DATA=true` and `SAMPLE_PASSWORD=<your own>` in `backend/.env` to get `alex@sample.local` and `riya@sample.local`.

## Environment variables

Backend (`backend/.env`, see `.env.example` for all options):

| Variable | Purpose |
|---|---|
| `JWT_SECRET` | **Required.** JWT signing and OTP hashing key. The app refuses to start without it |
| `ENV` | `development` or `production` |
| `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | Gmail address, app password and sender |
| `DATABASE_URL`, `UPLOAD_DIR`, `STATUS_MEDIA_DIR` | Storage locations |
| `CORS_ORIGINS` | Allowed frontend origins |
| `ADMIN_NOTIFICATION_EMAIL` | Private address that gets an email for each new registration (blank = off) |
| `SEED_SAMPLE_DATA`, `SAMPLE_PASSWORD` | Opt-in sample users |

Frontend (`frontend/.env.local`): `NEXT_PUBLIC_API_URL=http://localhost:8000` and `NEXT_PUBLIC_WS_URL=ws://localhost:8000/ws` (use `https://` and `wss://` in production).

`.env` files are git-ignored. Only the `.env.example` files are committed.

## Tests
```bash
cd backend
python tests/smoke_test.py                  # 132 checks: auth, chat, groups, receipts, WebSocket, disappearing messages
python tests/test_requests_privacy.py       # 64 checks: requests, blocking, status privacy
cd ../frontend && npx tsc --noEmit && npm run build
```

## How it works

```
Browser A ── REST POST /messages ──▶ FastAPI ──▶ SQLite (message + a receipt per recipient)
                                        └──▶ WebSocket manager ── "message.new" ──▶ Browser B
Browser B ── REST POST /read ───────▶ FastAPI ──▶ SQLite ── "message.status" ──▶ Browser A (ticks turn to read)
```
- **Writes use REST** (validated, authorised, idempotent via `client_id`). **Fan-out uses WebSocket.**
- The client reconnects with backoff, sends a heartbeat and re-syncs after every reconnect.
- Direct chats are unique per user pair. Unread count comes from per-recipient receipts.
- Interactive API docs: `http://localhost:8000/docs`.

**Main endpoints** (all JWT-protected except `/auth/*`): `/auth/*` (register with OTP, login, reset, logout) · `/users` · `/contacts` · `/conversations` (messages, members, read, disappearing timer) · `/messages` (delete, reactions) · `/attachments` · `/requests` and `/blocks` · `/status` (feed, media, privacy, views) · `/health`.

## Security

- **OTP:** 6 digits from a CSPRNG, emailed to the typed address, 5 minute expiry, single use, 5 wrong attempts destroy it, resend cooldown and per-email send cap. No hardcoded or dummy codes, and OTPs are never logged in production.
- **Passwords:** bcrypt only, with strength rules. Login errors are generic, and 5 failures lock the email for 15 minutes.
- **JWT:** secret comes from the environment, 7-day expiry, revocable on logout, all sessions invalidated on password reset.
- **Privacy:** emails are never shown to other users. Status media sits in a private folder and is served only to authorised viewers. Blocks and status privacy are enforced on the backend, so the API cannot be used to bypass them.

## Deployment

Prepared but **not yet deployed**. No live URL is claimed.

- **Backend → Render:** New → Blueprint → select this repo (`render.yaml`). Set `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`, `ADMIN_NOTIFICATION_EMAIL`, `SAMPLE_PASSWORD` in the dashboard; `JWT_SECRET` is generated. Keep **one instance** because the WebSocket registry is in memory. Render's **free** plan blocks outbound SMTP and wipes SQLite on redeploy, so use a paid plan (with its disk) for working OTP emails.
- **Frontend → Vercel:** import the repo, set Root Directory to `frontend`, add `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL`, then put the Vercel URL into the backend's `CORS_ORIGINS`.

## Limitations

- Not end-to-end encrypted. SQLite and the in-memory WebSocket registry mean a single backend process (Postgres and Redis would be the next step to scale).
- Login lockout is in memory and resets on restart. There is no per-IP rate limiting.
- Uploaded files are served by unguessable URL, with no virus scanning.

---
Made by **Pranjal Thakur**
