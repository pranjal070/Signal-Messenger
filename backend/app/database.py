"""SQLAlchemy engine/session setup. SQLite (FK enforcement + WAL) locally, or hosted Postgres via DATABASE_URL."""
from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import settings

IS_SQLITE = settings.DATABASE_URL.startswith("sqlite")
if IS_SQLITE:
    engine = create_engine(settings.DATABASE_URL, connect_args={"check_same_thread": False})
else:
    # pool_pre_ping + recycle: serverless Postgres (Neon) closes idle connections, so test one before use.
    engine = create_engine(settings.DATABASE_URL, pool_pre_ping=True, pool_recycle=300, pool_size=5, max_overflow=5)


@event.listens_for(engine, "connect")
def _sqlite_pragmas(dbapi_conn, _):
    if IS_SQLITE:
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.execute("PRAGMA journal_mode=WAL")
        cur.close()


SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def ensure_schema() -> None:
    """create_all() never alters existing tables, so add the auth columns to a pre-existing users table."""
    from sqlalchemy import inspect, text
    Base.metadata.create_all(engine)
    insp = inspect(engine)
    if "users" not in insp.get_table_names():
        return
    extra = []
    if "disappear_seconds" not in {c["name"] for c in insp.get_columns("conversations")}:
        extra.append("ALTER TABLE conversations ADD COLUMN disappear_seconds INTEGER NOT NULL DEFAULT 0")
    mcols = {c["name"] for c in insp.get_columns("messages")}
    if "is_system" not in mcols:
        extra.append("ALTER TABLE messages ADD COLUMN is_system BOOLEAN NOT NULL DEFAULT FALSE")
    if "expires_in" not in mcols:
        extra.append("ALTER TABLE messages ADD COLUMN expires_in INTEGER")
    if "expires_at" not in mcols:
        extra.append("ALTER TABLE messages ADD COLUMN expires_at TIMESTAMP")
    if "blocked_for_id" not in mcols:
        extra.append("ALTER TABLE messages ADD COLUMN blocked_for_id INTEGER REFERENCES users(id) ON DELETE SET NULL")
    if "statuses" in insp.get_table_names() and "media_name" not in {c["name"] for c in insp.get_columns("statuses")}:
        extra.append("ALTER TABLE statuses ADD COLUMN media_name VARCHAR(80)")
    extra.append("CREATE INDEX IF NOT EXISTS ix_messages_expires_at ON messages (expires_at)")
    cols = {c["name"] for c in insp.get_columns("users")}
    stmts = list(extra)
    if "email" not in cols:
        stmts.append("ALTER TABLE users ADD COLUMN email VARCHAR(254)")
    if "password_hash" not in cols:
        stmts.append("ALTER TABLE users ADD COLUMN password_hash VARCHAR(100)")
    if "email_verified" not in cols:
        stmts.append("ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT FALSE")
    if "token_version" not in cols:
        stmts.append("ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0")
    stmts.append("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email ON users (email)")
    with engine.begin() as conn:
        for st in stmts:
            conn.execute(text(st))
