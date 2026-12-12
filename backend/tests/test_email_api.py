"""HTTPS email transport (Brevo) against a local fake API. Run: python tests/test_email_api.py"""
import json, os, sys, threading
from http.server import BaseHTTPRequestHandler, HTTPServer

GOT = []
STATUS = [201]


class H(BaseHTTPRequestHandler):
    def do_POST(self):
        n = int(self.headers["content-length"])
        GOT.append((self.headers.get("api-key"), json.loads(self.rfile.read(n))))
        self.send_response(STATUS[0]); self.end_headers(); self.wfile.write(b"{}")

    def log_message(self, *a):
        pass


srv = HTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
os.environ.update(JWT_SECRET="x" * 48, BREVO_API_KEY="test-key", BREVO_API_URL=f"http://127.0.0.1:{srv.server_port}/send",
                  MAIL_FROM="Signal Clone <sender@example.com>", ADMIN_NOTIFICATION_EMAIL="admin@example.com",
                  ENV="production", DATABASE_URL="sqlite://")
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from datetime import datetime  # noqa: E402
from fastapi import HTTPException  # noqa: E402
from app.config import settings  # noqa: E402
from app.services import mailer  # noqa: E402

ok = []
def check(n, c): print(("PASS " if c else "FAIL ") + n); ok.append(bool(c))

check("configured with only an API key (no SMTP)", settings.smtp_configured and not settings.SMTP_USER)
mailer.send_otp_email("user@example.com", "123456", "register")
key, body = GOT[-1]
check("API key sent as header", key == "test-key")
check("sender, recipient, subject", body["sender"]["email"] == "sender@example.com" and body["to"] == [{"email": "user@example.com"}] and body["subject"])
check("code in html and text", "123456" in body["textContent"] and "1" in body["htmlContent"])
mailer.notify_admin_new_user("Ann", "ann@example.com", datetime.utcnow())
check("admin alert goes to the admin address", GOT[-1][1]["to"] == [{"email": "admin@example.com"}] and "New User Registered" in GOT[-1][1]["subject"])
STATUS[0] = 401
try:
    mailer.send_otp_email("user@example.com", "123456", "register"); raised = None
except HTTPException as e:
    raised = e.status_code
check("API rejection becomes a clean 503", raised == 503)
n = len(GOT)
mailer.notify_admin_new_user("Bob", "b@example.com", datetime.utcnow())
check("admin alert failure never raises", len(GOT) == n + 1)
print(f"{sum(ok)}/{len(ok)} checks passed")
