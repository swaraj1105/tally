"""Password hashing (stdlib scrypt) and signed login tokens."""

from __future__ import annotations

import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone

import jwt

_N, _R, _P = 2**14, 8, 1


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P)
    return f"scrypt${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, salt_hex, digest_hex = stored.split("$")
        if scheme != "scrypt":
            return False
        digest = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt_hex), n=_N, r=_R, p=_P)
        return hmac.compare_digest(digest, bytes.fromhex(digest_hex))
    except ValueError:
        return False


# Verified against when the email is unknown, so login takes the same time either way.
DUMMY_HASH = hash_password(secrets.token_hex(8))


def session_version(password_hash: str, secret: str) -> str:
    """Changes whenever the password changes, which ends every older session."""
    return hmac.new(secret.encode(), password_hash.encode(), hashlib.sha256).hexdigest()[:16]


def make_token(user_id: int, secret: str, days: int = 7, version: str = "") -> str:
    exp = datetime.now(timezone.utc) + timedelta(days=days)
    return jwt.encode({"sub": str(user_id), "pv": version, "exp": exp}, secret, algorithm="HS256")


def read_token(token: str, secret: str) -> tuple[int, str] | None:
    try:
        data = jwt.decode(token, secret, algorithms=["HS256"])
        return int(data["sub"]), str(data.get("pv", ""))
    except (jwt.PyJWTError, KeyError, ValueError):
        return None


def _reset_key(secret: str) -> str:
    # A separate key, so a reset link can never be used as a sign-in token or the other way round.
    return hmac.new(secret.encode(), b"password-reset", hashlib.sha256).hexdigest()


def make_reset_token(user_id: int, secret: str, password_hash: str, minutes: int) -> str:
    # The version ties the link to the current password, so it stops working once that changes.
    exp = datetime.now(timezone.utc) + timedelta(minutes=minutes)
    claims = {"sub": str(user_id), "pv": session_version(password_hash, secret), "exp": exp}
    return jwt.encode(claims, _reset_key(secret), algorithm="HS256")


def read_reset_token(token: str, secret: str) -> tuple[int, str] | None:
    return read_token(token, _reset_key(secret))
