"""
PalomaOS — JWT authentication module.

Validates credentials against the Google Sheets "Usuarios" tab (same source
NextAuth used) and issues short-lived access tokens + longer-lived refresh
tokens.  Emergency-fallback credentials are supported.

Environment variables consumed:
    JWT_SECRET          – HMAC key for signing (REQUIRED)
    JWT_ACCESS_MINUTES  – access token lifetime (default 480 = 8 h)
    JWT_REFRESH_DAYS    – refresh token lifetime (default 7)
    GOOGLE_SHEET_ID_MAIN, PALOMA_KEY, PALOMA_MAIL – Google Sheets creds
    EMERGENCY_EMAIL, EMERGENCY_PASSWORD – bcrypt-hashed fallback creds
"""

import hashlib
import hmac
import json
import logging
import os
import time
from base64 import urlsafe_b64decode, urlsafe_b64encode
from typing import Optional

import bcrypt
from pydantic import BaseModel

log = logging.getLogger("paloma.auth")

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------

JWT_SECRET: str = os.getenv("JWT_SECRET", os.getenv("NEXTAUTH_SECRET", ""))
JWT_ACCESS_MINUTES: int = int(os.getenv("JWT_ACCESS_MINUTES", "480"))   # 8 h
JWT_REFRESH_DAYS: int = int(os.getenv("JWT_REFRESH_DAYS", "7"))

GOOGLE_SHEET_ID_MAIN: str = os.getenv(
    "GOOGLE_SHEET_ID_MAIN",
    "1ExQIKrvfi8jyL4heBQJbRh_JOl5KZz5nnnq2W8TO1Bs",
)

# ---------------------------------------------------------------------------
# Minimal JWT helpers (HS256 only – avoids adding PyJWT dependency)
# ---------------------------------------------------------------------------

def _b64url_encode(data: bytes) -> str:
    return urlsafe_b64encode(data).rstrip(b"=").decode()


def _b64url_decode(s: str) -> bytes:
    padding = 4 - len(s) % 4
    return urlsafe_b64decode(s + "=" * padding)


def _jwt_encode(payload: dict, secret: str) -> str:
    header = {"alg": "HS256", "typ": "JWT"}
    segments = [
        _b64url_encode(json.dumps(header, separators=(",", ":")).encode()),
        _b64url_encode(json.dumps(payload, separators=(",", ":")).encode()),
    ]
    signing_input = f"{segments[0]}.{segments[1]}".encode()
    signature = hmac.new(secret.encode(), signing_input, hashlib.sha256).digest()
    segments.append(_b64url_encode(signature))
    return ".".join(segments)


def _jwt_decode(token: str, secret: str) -> Optional[dict]:
    """Decode and verify an HS256 JWT.  Returns None on any failure."""
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return None
        signing_input = f"{parts[0]}.{parts[1]}".encode()
        expected_sig = hmac.new(secret.encode(), signing_input, hashlib.sha256).digest()
        actual_sig = _b64url_decode(parts[2])
        if not hmac.compare_digest(expected_sig, actual_sig):
            return None
        payload = json.loads(_b64url_decode(parts[1]))
        if payload.get("exp", 0) < time.time():
            return None
        return payload
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Token creation
# ---------------------------------------------------------------------------

class UserPayload(BaseModel):
    id: str
    email: str
    name: str
    role: str


def create_access_token(user: UserPayload) -> str:
    payload = {
        "sub": user.id,
        "email": user.email,
        "name": user.name,
        "role": user.role,
        "type": "access",
        "iat": int(time.time()),
        "exp": int(time.time()) + JWT_ACCESS_MINUTES * 60,
    }
    return _jwt_encode(payload, JWT_SECRET)


def create_refresh_token(user: UserPayload) -> str:
    payload = {
        "sub": user.id,
        "email": user.email,
        "type": "refresh",
        "iat": int(time.time()),
        "exp": int(time.time()) + JWT_REFRESH_DAYS * 86400,
    }
    return _jwt_encode(payload, JWT_SECRET)


def decode_access_token(token: str) -> Optional[dict]:
    data = _jwt_decode(token, JWT_SECRET)
    if data and data.get("type") == "access":
        return data
    return None


def decode_refresh_token(token: str) -> Optional[dict]:
    data = _jwt_decode(token, JWT_SECRET)
    if data and data.get("type") == "refresh":
        return data
    return None


# ---------------------------------------------------------------------------
# Google Sheets user lookup  (same logic as frontend/src/lib/auth.ts)
# ---------------------------------------------------------------------------

def _get_sheets_service():
    from google.oauth2.service_account import Credentials
    from googleapiclient.discovery import build

    email = os.getenv("PALOMA_MAIL", "")
    key_raw = os.getenv("PALOMA_KEY", "")
    if not email or not key_raw:
        raise RuntimeError("PALOMA_MAIL / PALOMA_KEY not configured")

    key = key_raw.replace("\\n", "\n").strip('"')
    creds = Credentials.from_service_account_info(
        {
            "type": "service_account",
            "client_email": email,
            "private_key": key,
            "token_uri": "https://oauth2.googleapis.com/token",
        },
        scopes=["https://www.googleapis.com/auth/spreadsheets.readonly"],
    )
    return build("sheets", "v4", credentials=creds, cache_discovery=False)


def _fetch_users() -> list[list[str]]:
    """Fetch rows from the 'Usuarios' sheet: [ID, CORREO, PASSWORD_HASH, ROL]."""
    svc = _get_sheets_service()
    result = (
        svc.spreadsheets()
        .values()
        .get(spreadsheetId=GOOGLE_SHEET_ID_MAIN, range="Usuarios!A2:D")
        .execute()
    )
    return result.get("values", [])


def authenticate_user(email: str, password: str) -> Optional[UserPayload]:
    """Validate email+password against Google Sheets (or emergency creds).
    Returns UserPayload on success, None on failure."""

    normalized = email.strip().lower()

    # --- Emergency fallback ---
    em_email = os.getenv("EMERGENCY_EMAIL", "")
    em_pass = os.getenv("EMERGENCY_PASSWORD", "")
    if em_email and em_pass and normalized == em_email.strip().lower():
        if bcrypt.checkpw(password.encode(), em_pass.encode()):
            log.info("Emergency fallback login for %s", normalized)
            return UserPayload(
                id="Emergency_Jefe",
                email=em_email,
                name="Admin (Emergency)",
                role="Jefe_Campana",
            )

    # --- Google Sheets lookup ---
    try:
        rows = _fetch_users()
    except Exception as exc:
        log.error("Cannot reach Google Sheets for auth: %s", exc)
        return None

    for row in rows:
        if len(row) < 4:
            continue
        row_email = (row[1] or "").strip().lower()
        if row_email != normalized:
            continue
        stored_hash = row[2] or ""
        if not stored_hash:
            log.warning("User %s has no password hash", row_email)
            return None
        if bcrypt.checkpw(password.encode(), stored_hash.encode()):
            return UserPayload(
                id=row[0],
                email=row[1],
                name=row[0],
                role=row[3],
            )
        else:
            log.warning("Password mismatch for %s", row_email)
            return None

    return None
