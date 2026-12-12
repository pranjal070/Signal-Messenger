"""FastAPI application entrypoint.  Run:  uvicorn app.main:app --reload --port 8000"""
import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .config import settings
from .database import SessionLocal, ensure_schema
from . import models  # noqa: F401  (register tables)
from .routers import attachments, auth, contacts, conversations, messages, requests, status, users, ws


@asynccontextmanager
async def lifespan(_: FastAPI):
    ensure_schema()
    with SessionLocal() as db:  # housekeeping: drop expired OTPs and revoked-token rows
        from sqlalchemy import delete
        from .models import EmailOTP, RevokedToken, Status, utcnow
        db.execute(delete(EmailOTP).where(EmailOTP.expires_at < utcnow()))
        db.execute(delete(RevokedToken).where(RevokedToken.expires_at < utcnow()))
        db.commit()
    from .seed import ensure_bot, purge_demo_accounts
    with SessionLocal() as db:
        ensure_bot(db)
        if purge_demo_accounts(db):
            print("Removed leftover demo accounts.")
    if settings.SEED_SAMPLE_DATA:
        from .seed import seed_sample_data
        with SessionLocal() as db:
            print(seed_sample_data(db))
    from .services.disappearing import sweep_once, sweeper_loop
    await sweep_once()  # clear anything that expired while the server was down
    sweeper = asyncio.create_task(sweeper_loop())
    yield
    sweeper.cancel()


app = FastAPI(title="Signal Clone API", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=settings.CORS_ORIGINS, allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])

API = "/api"
for r in (auth.router, users.router, contacts.router, conversations.router, messages.router, attachments.router, status.router, requests.router):
    app.include_router(r, prefix=API)
app.include_router(ws.router)
app.mount("/uploads", StaticFiles(directory=settings.UPLOAD_DIR), name="uploads")


@app.get("/health")
def health():
    return {"status": "ok"}
