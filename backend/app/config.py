"""Environment-driven settings. Secrets are never hardcoded: JWT_SECRET must come from the environment."""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

# Load backend/.env if present (tiny loader so we don't need python-dotenv)
_env = BASE_DIR / ".env"
if _env.exists():
    for line in _env.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            v = v.split(" #")[0].strip()  # allow trailing comments
            os.environ.setdefault(k.strip(), v.strip().strip('"'))


def _bool(name: str, default: bool) -> bool:
    return os.getenv(name, str(default)).strip().lower() in ("1", "true", "yes", "on")


def normalize_db_url(url: str) -> str:
    """Hosted providers hand out postgres:// or postgresql:// URLs; SQLAlchemy needs the driver we ship (psycopg 3).
    Surrounding spaces/quotes from a dashboard paste are dropped. SQLite URLs pass through untouched."""
    url = url.strip().strip("'\"")
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


class Settings:
    ENV: str = os.getenv("ENV", "development").lower()
    IS_PROD: bool = ENV == "production"

    JWT_SECRET: str = os.getenv("JWT_SECRET", "")
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_DAYS: float = float(os.getenv("ACCESS_TOKEN_DAYS", "7"))

    # SQLite by default (local dev, tests). For a hosted Postgres (Neon, Supabase, Render...) set DATABASE_URL to the
    # connection string it gives you: "postgres://" and "postgresql://" are rewritten to the psycopg 3 driver.
    DATABASE_URL: str = normalize_db_url(os.getenv("DATABASE_URL", f"sqlite:///{BASE_DIR / 'signal.db'}"))
    UPLOAD_DIR: Path = Path(os.getenv("UPLOAD_DIR", str(BASE_DIR / "uploads"))).resolve()
    CORS_ORIGINS: list[str] = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",") if o.strip()]
    # Status photos/videos live OUTSIDE the public /uploads folder and are served only by an authenticated,
    # privacy-checked endpoint.
    STATUS_MEDIA_DIR: Path = Path(os.getenv("STATUS_MEDIA_DIR", "")).resolve() if os.getenv("STATUS_MEDIA_DIR") else UPLOAD_DIR.parent / "status_media"
    MAX_STATUS_MEDIA_BYTES: int = int(os.getenv("MAX_STATUS_MEDIA_MB", "25")) * 1024 * 1024
    MAX_UPLOAD_BYTES: int = int(os.getenv("MAX_UPLOAD_MB", "10")) * 1024 * 1024

    # Email. Either an HTTPS email API (BREVO_API_KEY: works on hosts that block SMTP ports, e.g. Render free)
    # or classic SMTP (Gmail by default). If BREVO_API_KEY is set it is used and SMTP is ignored.
    BREVO_API_KEY: str = "".join(os.getenv("BREVO_API_KEY", "").split()).strip("'\"")  # drop stray spaces, line breaks, quotes
    BREVO_API_URL: str = os.getenv("BREVO_API_URL", "https://api.brevo.com/v3/smtp/email")
    SMTP_HOST: str = os.getenv("SMTP_HOST", "smtp.gmail.com")
    SMTP_PORT: int = int(os.getenv("SMTP_PORT", "587"))
    SMTP_SECURITY: str = os.getenv("SMTP_SECURITY", "starttls").lower()
    SMTP_USER: str = os.getenv("SMTP_USER", "")
    SMTP_PASSWORD: str = os.getenv("SMTP_PASSWORD", "")
    MAIL_FROM: str = os.getenv("MAIL_FROM", "") or os.getenv("SMTP_USER", "")
    APP_NAME: str = os.getenv("APP_NAME", "Signal Clone")
    # Private: new-registration alerts go here. Never returned by any API and never sent to the frontend.
    ADMIN_NOTIFICATION_EMAIL: str = os.getenv("ADMIN_NOTIFICATION_EMAIL", "").strip()
    ADMIN_NAME: str = os.getenv("ADMIN_NAME", "SunoX")

    # OTP policy
    OTP_TTL_MINUTES: int = int(os.getenv("OTP_TTL_MINUTES", "5"))
    OTP_MAX_ATTEMPTS: int = int(os.getenv("OTP_MAX_ATTEMPTS", "5"))
    OTP_RESEND_COOLDOWN: int = max(30, min(60, int(os.getenv("OTP_RESEND_COOLDOWN_SECONDS", "45"))))
    OTP_MAX_SENDS: int = int(os.getenv("OTP_MAX_SENDS_PER_15_MIN", "5"))
    DEV_LOG_OTP: bool = _bool("DEV_LOG_OTP", False) and not IS_PROD  # can never be on in production

    # Optional sample data (2 users + 1 chat). Off by default; see seed.seed_sample_data.
    SEED_SAMPLE_DATA: bool = _bool("SEED_SAMPLE_DATA", False)
    SAMPLE_PASSWORD: str = os.getenv("SAMPLE_PASSWORD", "")  # password for both sample users; never hardcoded

    @property
    def smtp_configured(self) -> bool:
        """True when ANY email transport is configured (name kept for older call sites)."""
        return bool(self.BREVO_API_KEY or (self.SMTP_HOST and self.SMTP_USER and self.SMTP_PASSWORD))


settings = Settings()

if len(settings.JWT_SECRET) < 32:
    raise RuntimeError(
        "JWT_SECRET is missing or too short (min 32 chars). Set it in backend/.env — generate one with:\n"
        '  python -c "import secrets; print(secrets.token_urlsafe(48))"'
    )

settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
settings.STATUS_MEDIA_DIR.mkdir(parents=True, exist_ok=True)
