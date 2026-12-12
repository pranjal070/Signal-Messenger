"""bcrypt hashing + password policy. Plain-text passwords are never stored or logged."""
import re

import bcrypt

COMMON = {"password", "password1", "12345678", "123456789", "qwerty123", "iloveyou", "admin123", "welcome1", "letmein123"}


def validate_strength(pw: str) -> str:
    """Return the password if acceptable, else raise ValueError with a user-facing message."""
    problems = []
    if len(pw) < 8:
        problems.append("at least 8 characters")
    if len(pw.encode()) > 72:  # bcrypt only uses the first 72 bytes
        raise ValueError("Password is too long (max 72 bytes)")
    if not re.search(r"[a-z]", pw):
        problems.append("a lowercase letter")
    if not re.search(r"[A-Z]", pw):
        problems.append("an uppercase letter")
    if not re.search(r"\d", pw):
        problems.append("a number")
    if not re.search(r"[^A-Za-z0-9]", pw):
        problems.append("a special character")
    if problems:
        raise ValueError("Password needs " + ", ".join(problems))
    if pw.lower() in COMMON:
        raise ValueError("That password is too common")
    return pw


def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt(rounds=12)).decode()


def verify_password(pw: str, hashed: str | None) -> bool:
    if not hashed:
        return False
    try:
        return bcrypt.checkpw(pw.encode()[:72], hashed.encode())
    except ValueError:
        return False


# Used to keep login timing similar whether or not the email exists.
DUMMY_HASH = hash_password("dummy-password-for-timing")
