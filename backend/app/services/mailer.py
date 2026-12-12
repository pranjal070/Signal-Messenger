"""SMTP email delivery (Gmail by default) + the HTML OTP template. Uses only the standard library."""
import html
import logging
from datetime import datetime, timedelta, timezone
import json
import smtplib
import ssl
import urllib.error
import urllib.request
from email.message import EmailMessage
from email.utils import formataddr, parseaddr

from fastapi import HTTPException

from ..config import settings

log = logging.getLogger("mailer")

PURPOSE_COPY = {
    "register": ("Verify your email address", "Use this code to finish creating your account."),
    "reset": ("Reset your password", "Use this code to reset your password."),
}


def render_otp_email(code: str, purpose: str, ttl_minutes: int) -> tuple[str, str, str]:
    """Return (subject, html, plain_text). The code is the only dynamic, user-visible value and is HTML-escaped."""
    heading, intro = PURPOSE_COPY.get(purpose, PURPOSE_COPY["register"])
    app = html.escape(settings.APP_NAME)
    code = html.escape(code)
    digits = "".join(
        f'<td style="padding:0 4px"><div style="width:44px;height:56px;line-height:56px;text-align:center;font-size:28px;'
        f'font-weight:700;color:#1b1b1b;background:#f1f5fe;border:1px solid #d6e2fc;border-radius:10px;'
        f'font-family:Menlo,Consolas,monospace">{d}</div></td>' for d in code)
    page = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{heading}</title></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:32px 12px"><tr><td align="center">
 <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.08)">
  <tr><td style="background:#3A76F0;padding:28px 32px;text-align:center">
    <div style="display:inline-block;width:44px;height:44px;line-height:44px;border-radius:22px;background:#ffffff;color:#3A76F0;font-size:22px;font-weight:700">&#9993;</div>
    <div style="color:#ffffff;font-size:20px;font-weight:600;margin-top:10px">{app}</div></td></tr>
  <tr><td style="padding:32px 32px 8px">
    <h1 style="margin:0 0 8px;font-size:22px;color:#1b1b1b">{heading}</h1>
    <p style="margin:0;font-size:15px;line-height:1.5;color:#5c5c5c">{intro} Enter it in the app within <b>{ttl_minutes} minutes</b>.</p></td></tr>
  <tr><td align="center" style="padding:24px 32px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>{digits}</tr></table></td></tr>
  <tr><td style="padding:0 32px 28px"><p style="margin:0;font-size:13px;line-height:1.5;color:#8a8a8a">
    For your security, never share this code with anyone. {app} will never ask for it by phone, chat, or email.<br><br>
    If you didn&#39;t request this, you can safely ignore this email — your account has not been changed.</p></td></tr>
  <tr><td style="border-top:1px solid #ececec;padding:16px 32px;text-align:center;font-size:12px;color:#9a9a9a">
    This is an automated message from {app}. Please do not reply.</td></tr>
 </table></td></tr></table></body></html>"""
    text = (f"{heading}\n\n{intro}\n\nYour verification code: {code}\n\nIt expires in {ttl_minutes} minutes. "
            f"Never share this code with anyone.\nIf you didn't request it, ignore this email.\n— {settings.APP_NAME}")
    return f"{settings.APP_NAME}: {heading.lower()}", page, text


def _send(msg: EmailMessage) -> None:
    ctx = ssl.create_default_context()
    sec = settings.SMTP_SECURITY
    if sec == "ssl":
        server = smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15, context=ctx)
    else:
        server = smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15)
    with server:
        server.ehlo()
        if sec == "starttls":
            server.starttls(context=ctx)
            server.ehlo()
        if settings.SMTP_USER and sec != "none":
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        server.send_message(msg)


def _send_brevo(to: str, subject: str, page: str, text: str) -> None:
    """Send through Brevo's HTTPS API (port 443), for hosts that block SMTP. Standard library only."""
    from_name, addr = parseaddr(settings.MAIL_FROM)
    if not addr:
        raise OSError("MAIL_FROM must be a verified sender address")
    body = json.dumps({"sender": {"name": from_name or settings.APP_NAME, "email": addr}, "to": [{"email": to}],
                       "subject": subject, "htmlContent": page, "textContent": text}).encode()
    req = urllib.request.Request(settings.BREVO_API_URL, data=body, method="POST",
                                 headers={"api-key": settings.BREVO_API_KEY, "content-type": "application/json",
                                          "accept": "application/json",
                                          "user-agent": "signal-clone/1.0"})
    with urllib.request.urlopen(req, timeout=15) as resp:  # raises HTTPError (an OSError) on 4xx/5xx
        resp.read()


def _deliver(to: str, subject: str, page: str, text: str) -> None:
    """Pick the transport: Brevo HTTPS API when BREVO_API_KEY is set, otherwise SMTP."""
    if settings.BREVO_API_KEY:
        _send_brevo(to, subject, page, text)
        return
    msg = EmailMessage()
    msg["Subject"] = subject
    name, addr = parseaddr(settings.MAIL_FROM)
    msg["From"] = formataddr((name or settings.APP_NAME, addr or settings.SMTP_USER))
    msg["To"] = to
    msg.set_content(text)
    msg.add_alternative(page, subtype="html")
    _send(msg)


def send_otp_email(to: str, code: str, purpose: str) -> None:
    """Send the OTP to exactly the address the user typed. Raises HTTPException(503) on failure."""
    if not settings.smtp_configured:
        if settings.DEV_LOG_OTP:  # explicit, development-only opt-in; impossible when ENV=production
            print(f"[dev] OTP for {to} ({purpose}): {code}")
            return
        log.error("Email is not configured (set BREVO_API_KEY, or SMTP_USER and SMTP_PASSWORD)")
        raise HTTPException(503, "Email service isn't configured on the server. Please try again later.")
    subject, page, text = render_otp_email(code, purpose, settings.OTP_TTL_MINUTES)
    try:
        _deliver(to, subject, page, text)
    except smtplib.SMTPAuthenticationError:
        log.error("SMTP authentication failed — check SMTP_USER / SMTP_PASSWORD (Gmail needs an App Password)")
        raise HTTPException(503, "Couldn't send the verification email. Please try again later.")
    except urllib.error.HTTPError as exc:  # Brevo rejected it (bad key, unverified sender...): log the status only
        try:  # Brevo's error JSON ({"code","message"}) holds no secrets and says exactly what is wrong
            detail = json.loads(exc.read().decode("utf-8", "replace")).get("message", "")[:200]
        except Exception:
            detail = ""
        log.error("Email API rejected the message: HTTP %s %s", exc.code, detail)
        if exc.code == 401:  # shape of the configured key only (never the key itself) to help spot a bad paste
            k = settings.BREVO_API_KEY
            log.error("BREVO_API_KEY check: length=%d, starts_with_xkeysib=%s", len(k), k.startswith("xkeysib-"))
        raise HTTPException(503, "Couldn't send the verification email. Please try again later.")
    except (smtplib.SMTPException, OSError) as exc:  # never include the code in logs
        log.error("Email send failed: %s", type(exc).__name__)
        raise HTTPException(503, "Couldn't send the verification email. Please try again later.")


# ---------------------------------------------------------------- admin notification

def _fmt_when(when: datetime) -> str:
    when = when.replace(tzinfo=timezone.utc) if when.tzinfo is None else when.astimezone(timezone.utc)
    ist = when + timedelta(hours=5, minutes=30)
    return f"{when:%d %b %Y, %H:%M} UTC  ({ist:%H:%M} IST)"


def render_admin_new_user_email(name: str, email: str, when: datetime) -> tuple[str, str, str]:
    """(subject, html, text). Every user-supplied value is HTML-escaped; the subject is a fixed string."""
    app, admin = html.escape(settings.APP_NAME), html.escape(settings.ADMIN_NAME)
    n, e, w = html.escape(name), html.escape(email), html.escape(_fmt_when(when))
    rows = "".join(
        f'<tr><td style="padding:10px 0;border-bottom:1px solid #ececec;font-size:13px;color:#8a8a8a;width:120px">{k}</td>'
        f'<td style="padding:10px 0;border-bottom:1px solid #ececec;font-size:15px;color:#1b1b1b;font-weight:600">{v}</td></tr>'
        for k, v in (("Name", n), ("Email", e), ("Registered", w)))
    page = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>New user registered</title></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:32px 12px"><tr><td align="center">
 <table role="presentation" width="520" cellpadding="0" cellspacing="0" style="max-width:520px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.08)">
  <tr><td style="background:#3A76F0;padding:26px 32px">
    <div style="color:#cfe0ff;font-size:12px;letter-spacing:.12em;text-transform:uppercase">Admin notification</div>
    <div style="color:#ffffff;font-size:22px;font-weight:700;margin-top:6px">New user registered</div></td></tr>
  <tr><td style="padding:28px 32px 8px">
    <p style="margin:0 0 6px;font-size:16px;color:#1b1b1b">Hello {admin},</p>
    <p style="margin:0;font-size:15px;line-height:1.55;color:#5c5c5c">A new person has just verified their email and joined <b>{app}</b>. Welcome them aboard &#127881;</p></td></tr>
  <tr><td style="padding:12px 32px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{rows}</table></td></tr>
  <tr><td style="border-top:1px solid #ececec;padding:16px 32px;text-align:center;font-size:12px;color:#9a9a9a">
    Automated admin alert from {app}. Please do not reply.</td></tr>
 </table></td></tr></table></body></html>"""
    text = (f"Hello {settings.ADMIN_NAME},\n\nA new user just registered on {settings.APP_NAME}.\n\n"
            f"Name: {name}\nEmail: {email}\nRegistered: {_fmt_when(when)}\n\n— {settings.APP_NAME}")
    return "New User Registered - Signal Clone", page, text


def notify_admin_new_user(name: str, email: str, when: datetime) -> None:
    """Best-effort alert to ADMIN_NOTIFICATION_EMAIL. NEVER raises: a mail failure must not affect the registration.
    Logs only the exception type (no addresses, no credentials)."""
    to = settings.ADMIN_NOTIFICATION_EMAIL
    if not to or not settings.smtp_configured:
        return
    try:
        subject, page, text = render_admin_new_user_email(name, email, when)
        _deliver(to, subject, page, text)
    except Exception as exc:  # noqa: BLE001 - deliberately broad, see docstring
        log.error("Admin notification email failed: %s", type(exc).__name__)
