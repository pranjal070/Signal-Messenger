# Signal Clone — real-time messenger (Next.js + FastAPI)

A full-stack, Signal-inspired messaging app: one-to-one and group chats,
real-time delivery over WebSockets, typing indicators, delivery/read receipts, replies, reactions, attachments, **disappearing messages**, **email-OTP verified sign-up with bcrypt passwords and JWT sessions**,
emoji picker, dark mode and a Signal-style desktop / tablet / mobile interface.

> Independent demo project — original code, not affiliated with Signal Foundation. Messages are stored in SQLite and are
> **not** end-to-end encrypted.

## Features

| Area | What works |
|---|---|
| Auth | **Email + real OTP** sign-up (code emailed via SMTP, 5 min expiry, resend cooldown, attempt limit), **bcrypt** passwords with strength rules, email/password login, **forgot/reset password via OTP**, JWT sessions (revocable, expiry handled), persistent login, protected routes + APIs, logout |
| Contacts | Add by email/username, search directory, list/search contacts, start chats from search |
| 1:1 chat | Real-time send/receive, SQLite persistence, timestamps + day separators, sending/sent/delivered/read ticks, typing indicator, auto-scroll, "new messages" button, infinite scroll history, reconnect + resync, retry failed sends |
| Groups | Create (name, description, photo/colour), add/remove members, promote/demote admins, edit group info, leave group, sender names, real-time + persisted group messages. New members only see messages sent after they joined |
| Extras | Emoji picker, image/file attachments (≤10 MB, paste or pick), reply-to quotes, one reaction per user per message, delete for everyone, dark/light/system theme, toast notifications, unread badges + tab-title count, always-online **Signal Bot** to try the app solo |
| Placeholders (clearly labelled "Coming soon") | Voice/video calls, Stories, Linked devices, most Privacy and Notification toggles |
| Responsive | Desktop (nav rail + list + chat + info pane), tablet (list + chat, info as drawer), mobile (single pane with back button) |

## Tech stack
- **Frontend:** Next.js 14 (App Router) · TypeScript · Tailwind CSS · lucide-react
- **Backend:** Python 3.11+ · FastAPI · SQLAlchemy 2 · SQLite · PyJWT · bcrypt · smtplib (Gmail SMTP)
- **Real-time:** native WebSockets (FastAPI/Starlette)

## Project structure
```
signal-clone/
├── backend/
│   ├── app/
│   │   ├── main.py            # app factory, CORS, routers, static /uploads, startup seeding
│   │   ├── config.py          # env-driven settings
│   │   ├── database.py        # engine/session (FK + WAL pragmas)
│   │   ├── seed.py            # bot + optional 2-user sample data (SEED_SAMPLE_DATA)
│   │   ├── models/            # SQLAlchemy models
│   │   ├── schemas/           # Pydantic request validation
│   │   ├── routers/           # auth, users, contacts, conversations, messages, attachments, ws
│   │   ├── services/          # chat logic, demo bot, mailer.py (SMTP + HTML template), otp.py (OTP lifecycle)
│   │   ├── websocket/         # connection manager
│   │   └── utils/             # security.py (JWT + auth dependency), passwords.py (bcrypt + policy), identifiers.py
│   ├── tests/smoke_test.py    # API + WebSocket end-to-end test (132 checks)
│   ├── tests/test_requests_privacy.py  # message requests / blocking / status privacy (64 checks)
│   └── requirements.txt
├── frontend/
│   ├── app/                   # routes: /login, /chat, /settings
│   ├── components/            # UI (Sidebar, ChatPanel, MessageBubble, Composer, modals…)
│   ├── hooks/                 # useAuth, useChat (state + socket), useTheme, useToast
│   ├── services/              # api.ts (REST), socket.ts (reconnecting WS), format.ts
│   ├── types/  styles/  public/
├── render.yaml                # Render blueprint (API)
└── README.md
```

## Local setup

### 1. Backend (port 8000)
```bash
cd backend
python -m venv venv && source venv/bin/activate      # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                                  # Windows: copy .env.example .env
```
Edit `backend/.env` — two things are **required**:

1. `JWT_SECRET` (≥ 32 chars; the app refuses to start without it). Generate one:
   `python -c "import secrets; print(secrets.token_urlsafe(48))"`
2. SMTP credentials so OTP emails can be sent (see **Gmail SMTP setup** below).

```bash
uvicorn app.main:app --reload --port 8000
```
On first start the database (`backend/signal.db`) is created. An existing database from an earlier version is upgraded automatically (new auth columns are added; old demo users are removed). To start fresh, stop the server and delete `signal.db`. API docs: <http://localhost:8000/docs>.

#### Gmail SMTP setup
1. Turn on **2-Step Verification** for the Gmail account.
2. Google Account → Security → **App passwords** → create one (16 characters).
3. In `.env`: `SMTP_USER=you@gmail.com`, `SMTP_PASSWORD=<app password>`, `MAIL_FROM=Signal Clone <you@gmail.com>`
   (`SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_SECURITY=starttls` are the defaults; use `465` + `ssl` if 587 is blocked).

Do **not** use your normal Gmail password. Nodemailer is a Node library — this FastAPI backend uses Python's `smtplib` against the same Gmail SMTP server.

*Development shortcut:* with SMTP unconfigured, set `DEV_LOG_OTP=true` to print the (still random) code to the server console. This flag is ignored when `ENV=production`.

### 2. Frontend (port 3000)
```bash
cd frontend
npm install
cp .env.example .env.local          # points at http://localhost:8000
npm run dev                         # or: npm run build && npm start
```
Open <http://localhost:3000>.

### 3. Try real-time messaging
Open two different browsers (or one normal + one private window), sign in as **alice** in one and **bob** in the other, and chat. To test the real email flow, click **Create account** and register with your own email address.

### Tests
```bash
cd backend && python tests/smoke_test.py                  # 132 checks, throw-away database
cd backend && python tests/test_requests_privacy.py       # 64 checks: message requests, blocking, status privacy (12 scenarios)
cd frontend && npx tsc --noEmit && npm run build
```

## Phone layout & Updates (status)
On phones a WhatsApp-style bottom bar switches between **Chats · Updates · Communities · Calls** (a rail on desktop). 
* **Updates** — 24-hour status: post a text status (8 background colours), a photo or a video (up to 25 MB) with a caption. People allowed by your *Status privacy* setting see it in *Recent updates*,
  open it in a full-screen story viewer (progress bars, tap left/right, hold to pause), and it moves to *Viewed updates*. You see the view count and who viewed it, and can delete it. Expired statuses are purged automatically.
* **Communities** — all your group chats in one list, with a *New group* shortcut.
* **Calls** — placeholder (not implemented).
API: `GET/POST /api/status`, `POST /api/status/media`, `GET /api/status/{id}/media`, `POST /api/status/{id}/view`, `GET /api/status/{id}/views`, `DELETE /api/status/{id}`.

## Message requests & blocking
* **Finding people** — *New message* searches by name or username (or an exact email). Tap the profile icon to see their profile and a **Message** button.
* **First contact is a request.** The first message to someone who hasn't saved you (and has no earlier chat with you) lands in their **Requests** tab (name, picture, preview), not in their chat list. They can **Accept**, **Delete** or **Block**. Until they accept, they can't reply, you can send at most 5 messages, and they don't get read receipts. After **Accept** the chat is two-way and listed normally. A deleted request re-opens only if you write again.
* **Block is silent.** The blocked person is never notified: their messages are stored but never shown to you, no push/receipt/typing reaches you, and they can't see your status. You can't message someone you blocked. Manage blocks in **Settings → Privacy → Blocked users** (Unblock) or from the chat info panel. Calls are placeholders in this build; the same block check lives in `services/relations.py` so calls can reuse it.
* Tables: `message_requests` (sender, receiver, status pending/accepted/dismissed, timestamps, one per conversation), `user_blocks` (blocker, blocked, unique pair). A direct chat with no request row is an already-accepted (older) chat. Race-safe: unique constraints plus IntegrityError handling.
* API: `GET /api/requests`, `POST /api/requests/{id}/accept`, `DELETE /api/requests/{id}`, `POST /api/requests/{id}/block`, `GET/POST /api/blocks`, `DELETE /api/blocks/{user_id}`. All need a JWT and only the receiver / owner can act (others get 404). WS event: `blocks.changed`.

## Status privacy
**Settings → Privacy → Status privacy**: *All contacts*, *All contacts except…*, *Only share with…*, *Nobody*, with a checkbox picker and **Save changes**. Saved per user in SQLite (`status_privacy`, `status_privacy_entries`) and **enforced on the server** at read time, so a change applies at once to existing unexpired statuses. Excluded people get the same 404 as for a missing status, and nobody else can read your hide/only lists; only you can see your viewer list. "Contacts" = people you saved plus people whose request you accepted, minus blocked users. Status photos/videos are stored in a private folder (`STATUS_MEDIA_DIR`, not under `/uploads`) and served only to authorised viewers by `GET /api/status/{id}/media` (JWT + privacy check). API: `GET/PUT /api/status/privacy`.

### Manual test guide
1. Register/login two users in two browsers (A and B). A: *New message* → search B → profile → **Message** → send. B: **Requests** tab shows A with a preview (A sees "Message request sent").
2. B opens it → composer is replaced by Accept / Delete / Block. **Accept** → B can reply; both see the chat; refresh/restart: still there.
3. B: chat info → **Block A** (confirmation). A keeps sending with no error, B sees nothing. Settings → Privacy → Blocked users → **Unblock**.
4. A: Updates → post a status. B (a contact) sees it. A: Settings → Privacy → *All contacts except…* → tick B → **Save changes**. B's status feed no longer shows it (and a direct media URL returns 404). Try *Only share with…* → B, and *Nobody*.
5. Statuses disappear after 24 h (automatic purge; also unavailable immediately after expiry). Log out/in or restart the backend: settings and requests persist.

## Keyboard shortcuts
Press **?** in the app for the list. `Ctrl/⌘+K` or `/` search · `Alt+↑/↓` previous/next chat · `Alt+N` new message · `Alt+G` new group · `Alt+M` focus the message box · `Alt+I` chat info · `Alt+T` dark mode · `Esc` close panel/dialog · `Enter` send, `Shift+Enter` new line. Single-key shortcuts are ignored while you type, and `Alt` combos use physical keys so they also work with Option on a Mac.

## Disappearing messages
Open **Info → Disappearing messages** (or the ⋮ menu) and pick Off, 30 seconds, 5 minutes, 1 hour, 1 day or 1 week. In a direct chat either person can change it; in a group only admins can. A centred notice records who changed it, and the header shows a timer icon.
* Like Signal, the timer starts **when the message is read** by someone other than its sender (in a group: the first reader). Until then the bubble shows a timer icon and the message never expires; after that it shows a live countdown. The chat's timer is copied onto each message at send (`messages.expires_in`), so it applies to messages sent after the change. The server sets `expires_at` on read and pushes `message.expiry` so both sides start counting together.
* A background sweeper (every 5 s) **permanently deletes** expired messages together with their receipts, reactions and uploaded files, and pushes `message.expired` so the bubble vanishes live on every open client. History and previews also filter on `expires_at`, so an expired message is never returned even before the sweep.
* Existing databases are upgraded automatically (`conversations.disappear_seconds`, `messages.expires_in`, `messages.expires_at`, `messages.is_system`).

## Accounts
There are **no demo accounts**. Create one with **Create account** — you verify your email with a real OTP, then set a profile and password.
Every new account gets a welcome chat with the always-online Signal Bot. To try chatting, register two accounts (e.g. in a normal and a private window).
### Sample data (opt-in, 2 users)
So reviewers can use the app immediately without registering, set these in `backend/.env` (or on the host) **before the first start**:
```
SEED_SAMPLE_DATA=true
SAMPLE_PASSWORD=Pick@AStrongOne1     # your own password (8+ chars, upper, lower, digit)
```
On start the app creates two verified users, **Alex Morgan** (`alex@sample.local`) and **Riya Sharma** (`riya@sample.local`), who are contacts of each other and share one conversation: 6 messages over a few hours, with a reply, two reactions and one unread message. Log in with either email + `SAMPLE_PASSWORD` (open the second one in a private window to chat live). It is idempotent, does nothing if `SAMPLE_PASSWORD` is missing or weak, and is **off by default**, so your own database stays clean.

Databases from older versions that still contain the old `*@demo.test` users are cleaned automatically on the next start.

## Environment variables

**Backend (`backend/.env`)** — see `.env.example` for comments

| Variable | Default | Purpose |
|---|---|---|
| `JWT_SECRET` | **required** | JWT signing + OTP hashing key (≥ 32 chars). Never hardcoded |
| `ACCESS_TOKEN_DAYS` | `7` | JWT lifetime |
| `ENV` | `development` | `production` forces `DEV_LOG_OTP` off |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURITY` | `smtp.gmail.com` / `587` / `starttls` | Mail server (`starttls`, `ssl`, or `none` for local test servers) |
| `SMTP_USER` / `SMTP_PASSWORD` | – | Gmail address + **App Password** |
| `SEED_SAMPLE_DATA` / `SAMPLE_PASSWORD` | `false` / – | Opt in to the 2 sample users (see *Sample data*). The password is yours; it is never in the source |
| `MAIL_FROM`, `APP_NAME` | `SMTP_USER`, `Signal Clone` | Sender and branding in the email |
| `OTP_TTL_MINUTES` | `5` | OTP lifetime |
| `OTP_MAX_ATTEMPTS` | `5` | Wrong guesses before the OTP is destroyed |
| `OTP_RESEND_COOLDOWN_SECONDS` | `45` | Resend cooldown (clamped to 30–60) |
| `OTP_MAX_SENDS_PER_15_MIN` | `5` | Max codes per email per 15 min |
| `DEV_LOG_OTP` | `false` | Dev-only console OTP when SMTP is unset (ignored in production) |
| `DATABASE_URL`, `UPLOAD_DIR`, `CORS_ORIGINS`, `MAX_UPLOAD_MB` | see file | Storage / CORS / limits |
| `STATUS_MEDIA_DIR`, `MAX_STATUS_MEDIA_MB` | `<uploads>/../status_media`, `25` | Private folder / size limit for status photos & videos |
| `ADMIN_NOTIFICATION_EMAIL` | blank | Receives an email for each new registration (private; blank = off) |
| `ADMIN_NAME` | `SunoX` | Greeting name in the admin email |

**Frontend (`frontend/.env.local`)**

| Variable | Example |
|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` |
| `NEXT_PUBLIC_WS_URL` | `ws://localhost:8000/ws` (use `wss://` in production) |

## Database schema
SQLite via SQLAlchemy, foreign keys enforced (`PRAGMA foreign_keys=ON`), WAL mode.

```
users(id, email*, password_hash (bcrypt), email_verified, token_version, username*, phone*, display_name, about,
      avatar_url, avatar_color, is_bot, last_seen, created_at)
email_otps(id, email, purpose 'register'|'reset', code_hash (HMAC), expires_at, attempts, send_count,
           window_start, last_sent_at)                                            UNIQUE(email, purpose)
revoked_tokens(jti PK, expires_at)                                                   -- logged-out JWTs
contacts(id, owner_id→users, contact_user_id→users, nickname, created_at)          UNIQUE(owner, contact)
conversations(id, type 'direct'|'group', name, description, avatar_url, avatar_color,
              direct_key*, created_by→users, disappear_seconds, created_at)
conversation_members(id, conversation_id→conversations, user_id→users, role 'admin'|'member', joined_at)
                                                                                   UNIQUE(conversation, user)
messages(id, conversation_id→conversations, sender_id→users, body, reply_to_id→messages,
         client_id, is_deleted, is_system, expires_at*, created_at)                INDEX(conversation_id, created_at)
message_receipts(id, message_id→messages, user_id→users, delivered_at, read_at)    UNIQUE(message, user)
                                                                                   INDEX(user_id, read_at)
message_reactions(id, message_id→messages, user_id→users, emoji, created_at)       UNIQUE(message, user)
attachments(id, uploader_id→users, message_id→messages, filename, stored_name, content_type, size, created_at)
```
* `*` = unique. **Direct chats are unique per pair** via `direct_key = "<minUserId>:<maxUserId>"`.
* One `message_receipts` row exists per *recipient*. **Unread count** = receipts for the viewer with `read_at IS NULL`
  in that conversation (indexed). Message status for the sender is the aggregate: `read` when every recipient has read,
  `delivered` when every recipient has received it, otherwise `sent`.
* **Passwords** are stored only as bcrypt hashes. **OTPs** are stored only as a keyed HMAC hash, are single-use, and the row is deleted on success, expiry or after too many wrong attempts.
* Deleting a message keeps the row (`is_deleted=true`, body cleared) so replies and unread math stay consistent.

## REST API
Base URL `http://localhost:8000/api`. All routes except the public `/auth/*` ones need `Authorization: Bearer <JWT>`.
Errors return `{"detail": "message"}` with a suitable status (401, 403, 404, 409, 413, 415, 422).

| Method & path | Description |
|---|---|
| `POST /auth/register/request-otp` `{email}` | Email a 6-digit code (409 if the email is already registered) |
| `POST /auth/register/verify-otp` `{email, otp}` | Verify the emailed code → `{signup_token}` (20 min) |
| `POST /auth/register` `{signup_token, display_name, password, username?, avatar_url?, avatar_color?}` | Create the verified account → `{access_token, user}` |
| `POST /auth/login` `{email, password}` | Log in → `{access_token, user}` (generic error; 5 failures lock the email for 15 min) |
| `POST /auth/forgot-password` `{email}` | Email a reset code. Same response whether or not the email exists |
| `POST /auth/forgot-password/verify-otp` `{email, otp}` | → `{reset_token}` (10 min, single use) |
| `POST /auth/reset-password` `{reset_token, new_password}` | Set a new password; signs out all existing sessions |
| `POST /auth/resend-otp` `{email, purpose: register\|reset}` | Resend (subject to cooldown / send cap → `429` + `Retry-After`) |
| `POST /auth/logout` | Revoke the current token server-side |
| `GET /users/me` · `PATCH /users/me` | Current profile / update name, about, avatar |
| `GET /users/search?q=` · `GET /users/{id}` | Directory search / user lookup |
| `GET /contacts?q=` · `POST /contacts` `{user_id \| identifier}` · `DELETE /contacts/{id}` | Contacts |
| `GET /conversations?q=` | Conversations (latest activity first) with members, last message, `unread_count` |
| `POST /conversations/direct` `{user_id}` | Get-or-create the unique 1:1 conversation |
| `POST /conversations/group` `{name, member_ids, description?, avatar_url?, avatar_color?}` | Create group (creator = admin) |
| `GET /conversations/{id}` · `PATCH /conversations/{id}` | Details / edit group (admin) |
| `POST /conversations/{id}/members` `{user_ids}` | Add members (admin) |
| `DELETE /conversations/{id}/members/{user_id}` | Remove member (admin) or leave (self) |
| `PATCH /conversations/{id}/members/{user_id}` `{role}` | Promote / demote (admin) |
| `GET /conversations/{id}/messages?before_id=&limit=` | Paginated history (oldest→newest) + `has_more` |
| `POST /conversations/{id}/messages` `{body, reply_to_id?, attachment_id?, client_id?}` | Send message |
| `POST /conversations/{id}/read` | Mark all as read → pushes read receipts |
| `DELETE /messages/{id}` | Delete for everyone (sender only) |
| `PUT /conversations/{id}/disappearing` `{seconds}` | Disappearing-message timer: `0` (off), `30`, `300`, `3600`, `86400`, `604800`. Direct: either person; group: admins |
| `PUT /messages/{id}/reaction` `{emoji}` · `DELETE /messages/{id}/reaction` | Set/toggle/remove your reaction |
| `POST /attachments` (multipart `file`) | Upload (≤10 MB, executable/HTML types blocked) → `{id,url,...}` |
| `POST /uploads/avatar` (multipart `file`) | Upload an avatar image → `{url}` |
| `GET /health` | Liveness probe |

Files are served from `GET /uploads/<stored-name>`.

## WebSocket architecture
Endpoint: `ws://host/ws?token=<JWT>` (invalid token → close code `4401`).

```
 Browser A ──REST POST /messages──▶ FastAPI ──▶ SQLite (message + one receipt per recipient)
                                       │
                                       └─▶ ConnectionManager ──ws "message.new"──▶ Browser B (+ A's other tabs)
 Browser B ──REST POST /read──────▶ FastAPI ──▶ SQLite (read_at) ──ws "message.status"──▶ Browser A  (✓✓ turns "read")
 Browser A ──ws {"type":"typing"}─▶ FastAPI ─────────────────────ws "typing"──────────▶ other members
```
* **Writes go through REST** (validated, authorised, idempotent via `client_id`); **fan-out goes through WebSocket**.
* `ConnectionManager` maps `user_id → set(WebSocket)` (multiple tabs/devices). First socket → user is *online* (broadcast
  `presence`); last socket closed → *offline* + `last_seen` stored.
* **Delivery receipts:** recipients connected at send time are marked delivered immediately; others are marked (and the
  sender notified) the moment they connect.
* **Reconnection:** the client reconnects with exponential backoff + jitter, sends a 25 s heartbeat and on every
  reconnect re-fetches conversations and the open chat so nothing is missed. Sends made while offline show *Retry*.

| Client → server | |
|---|---|
| `{"type":"typing","conversation_id":1,"is_typing":true}` | Typing indicator (relayed to other members) |
| `{"type":"ping"}` | Heartbeat → `{"type":"pong"}` |

| Server → client | Payload |
|---|---|
| `ready` | `online_user_ids`, `bot_ids` |
| `message.new` | full message object |
| `message.status` | `conversation_id`, `updates:[{message_id,status}]` (to the sender) |
| `message.deleted` / `message.reaction` | ids (+ `reactions`) |
| `message.expired` | `conversation_id`, `message_ids` — remove these bubbles now |
| `typing` | `conversation_id`, `user_id`, `is_typing` |
| `presence` | `user_id`, `is_online`, `last_seen` |
| `user.updated` | updated profile |
| `conversation.updated` / `conversation.removed` / `conversation.read` | `conversation_id` |

### Admin registration alert
When a user **finishes registering** (account saved in the database), the backend emails `ADMIN_NOTIFICATION_EMAIL` — subject
**"New User Registered - Signal Clone"**, with the user's name, email, registration date/time (UTC + IST) and a welcome message. It reuses the OTP SMTP settings
and `services/mailer.py`. It is sent in a background task *after* the response, so it never delays or breaks a registration: if it fails, the error type is logged and the user keeps their account.
Nothing is sent for failed or duplicate registrations or OTP failures. The address lives only in `backend/.env` — it is never returned by the API or included in the frontend.

## Authentication & security design
* **OTP:** 6 digits from `secrets.randbelow` (CSPRNG), delivered by SMTP to exactly the address typed, expires in 5 min, single use,
  max 5 wrong attempts (then the code is destroyed), 30–60 s resend cooldown plus a per-email send cap. There are no hardcoded or dummy codes,
  and OTPs are never logged (the dev console option is impossible when `ENV=production`). If the email can't be sent the OTP is discarded and the API returns 503.
* **Passwords:** ≥ 8 chars with upper, lower, number and special character (≤ 72 bytes, common passwords rejected), bcrypt (cost 12). Login errors are generic and
  timing-equalised; 5 failures lock the email for 15 minutes. Forgot-password never reveals whether an email is registered.
* **JWT:** HS256 signed with `JWT_SECRET` from the environment (app refuses to start without it), 7-day expiry, `jti` + per-user `token_version`.
  Every protected REST route and the WebSocket verify the token; expired and invalid tokens return `401` with a clear message and the UI clears credentials and
  redirects to login. **Logout** revokes the token server-side; resetting a password invalidates all sessions.
* Emails are private: other users never see them (only an exact-match search/add by email works).

## Deployment

### Backend → Render (or Railway)
1. Push the repo to GitHub. In Render choose **New → Blueprint** and select the repo (`render.yaml`), or create a Web Service with
   root `backend`, build `pip install -r requirements.txt`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
2. **Persistent storage:** attach a disk at `/var/data` and set `DATABASE_URL=sqlite:////var/data/signal.db` and
   `UPLOAD_DIR=/var/data/uploads` (Render disks need a paid plan; on Railway add a Volume mounted at `/data` and use `/data/...`).
   Without a disk the data resets on every deploy (set `SEED_SAMPLE_DATA` to re-create the sample users).
3. Set `ENV=production`, `JWT_SECRET` (random, ≥ 32 chars), `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` and `CORS_ORIGINS=https://<your-app>.vercel.app`.
4. Keep **one instance**: the WebSocket registry is in memory.

### Frontend → Vercel
1. Import the repo, set **Root Directory** to `frontend`.
2. Environment variables: `NEXT_PUBLIC_API_URL=https://<api-host>`, `NEXT_PUBLIC_WS_URL=wss://<api-host>/ws`.
3. Deploy, then put the Vercel URL into the backend's `CORS_ORIGINS`.

> This repository is **prepared** for deployment (config files included) but has **not** been deployed by the author of this
> document — no live URL is claimed.

## Assumptions & limitations
- **Not end-to-end encrypted.** Login lockout and the OTP rate limits are tracked per email (login lockout is in memory and resets on restart); there is no per-IP limiting or CAPTCHA. Gmail limits how many emails an account may send per day.
- Presence/typing use an in-memory registry → single backend process. Scaling out needs Redis pub/sub (the manager is the only place to change).
- SQLite is great for a demo but limits write concurrency; swap `DATABASE_URL` for Postgres for real workloads.
- Uploaded files are served publicly by (unguessable) URL; no virus scanning or image resizing.
- Group read status is "read by **all** recipients". Reactions: one per user per message.
- Message actions (react / reply / more) appear on hover on desktop; on touch devices tap a message to reveal them.
- Voice/video calls (so blocking can't yet affect calls), linked devices, message search and push notifications are not implemented (placeholders are labelled).

## Feature checklist
**Completed:** everything in *Features* above, plus unique direct conversations, unread counts, delivery/read receipts, WebSocket
reconnect, pagination, validation + error/loading states, optional sample data, disappearing messages, message requests, blocking, status privacy, API + WebSocket tests (132 + 64 checks).
**Not implemented:** voice/video calls, Stories, linked devices, privacy toggles (read receipts, screen lock,
blocking), notification sounds/desktop push, in-chat message search, SMS/phone OTP, change-password-while-logged-in, per-device session list.
