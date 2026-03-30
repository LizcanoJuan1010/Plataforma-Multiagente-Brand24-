"""
PalomaOS - Platform Account Storage.
CRUD para cuentas de plataformas conectadas (Twitter, Meta, Email, etc).
MongoDB primary, JSON fallback.
"""
import json
from datetime import datetime, timezone
from pathlib import Path

from config import BASE_DIR
from db import get_db

_DATA_DIR = BASE_DIR / "account_data"
_ACCOUNTS_FILE = _DATA_DIR / "accounts.json"

VALID_PLATFORMS = {"twitter", "meta", "instagram", "email", "telegram", "youtube"}

# Fields per platform (key, label, sensitive)
PLATFORM_FIELDS: dict[str, list[dict]] = {
    "twitter": [
        {"key": "api_key", "label": "API Key", "sensitive": True},
        {"key": "api_secret", "label": "API Secret", "sensitive": True},
        {"key": "access_token", "label": "Access Token", "sensitive": True},
        {"key": "access_token_secret", "label": "Access Token Secret", "sensitive": True},
    ],
    "meta": [
        {"key": "app_id", "label": "App ID", "sensitive": False},
        {"key": "app_secret", "label": "App Secret", "sensitive": True},
        {"key": "page_id", "label": "Page ID", "sensitive": False},
        {"key": "page_access_token", "label": "Page Access Token", "sensitive": True},
    ],
    "instagram": [
        {"key": "business_account_id", "label": "Business Account ID", "sensitive": False},
    ],
    "email": [
        {"key": "api_key", "label": "Resend API Key", "sensitive": True},
        {"key": "from_address", "label": "From Address", "sensitive": False},
    ],
    "telegram": [
        {"key": "bot_token", "label": "Bot Token", "sensitive": True},
        {"key": "alert_chat_id", "label": "Alert Chat ID", "sensitive": False},
    ],
    "youtube": [
        {"key": "api_key", "label": "API Key", "sensitive": True},
        {"key": "channel_id", "label": "Channel ID", "sensitive": False},
    ],
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _ensure_dir() -> Path:
    _DATA_DIR.mkdir(parents=True, exist_ok=True)
    return _DATA_DIR


def _load_accounts_json() -> list[dict]:
    _ensure_dir()
    if not _ACCOUNTS_FILE.exists():
        return []
    try:
        return json.loads(_ACCOUNTS_FILE.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return []


def _save_accounts_json(accounts: list[dict]) -> None:
    _ensure_dir()
    _ACCOUNTS_FILE.write_text(
        json.dumps(accounts, ensure_ascii=False, indent=2), encoding="utf-8"
    )


def _mask_value(value: str) -> str:
    """Mask sensitive values: show only last 4 chars."""
    if not value or len(value) <= 4:
        return "****"
    return f"****{value[-4:]}"


def _mask_config(config: dict, platform: str) -> dict:
    """Return config with sensitive fields masked."""
    fields = PLATFORM_FIELDS.get(platform, [])
    sensitive_keys = {f["key"] for f in fields if f.get("sensitive")}
    masked = {}
    for k, v in config.items():
        if k in sensitive_keys and v:
            masked[k] = _mask_value(v)
        else:
            masked[k] = v
    return masked


def _determine_status(config: dict, platform: str) -> str:
    """Determine connection status based on whether required fields are filled."""
    fields = PLATFORM_FIELDS.get(platform, [])
    if not fields:
        return "disconnected"
    for f in fields:
        val = config.get(f["key"], "")
        if not val:
            return "disconnected"
    return "connected"


# ---- Public API (async, MongoDB primary, JSON fallback) ----


async def get_all_accounts(user_id: str) -> list[dict]:
    """Get all platform accounts for a user, with sensitive fields masked."""
    db = get_db()
    if db is not None:
        cursor = db["platform_accounts"].find({"user_id": user_id}, {"_id": 0})
        accounts = await cursor.to_list(length=50)
    else:
        all_accounts = _load_accounts_json()
        accounts = [a for a in all_accounts if a.get("user_id") == user_id]

    # Mask sensitive fields before returning
    for acc in accounts:
        acc["config"] = _mask_config(acc.get("config", {}), acc["platform"])
    return accounts


async def get_account(user_id: str, platform: str) -> dict | None:
    """Get a specific platform account (unmasked, for internal use)."""
    db = get_db()
    if db is not None:
        doc = await db["platform_accounts"].find_one(
            {"user_id": user_id, "platform": platform}, {"_id": 0}
        )
        return doc

    accounts = _load_accounts_json()
    for a in accounts:
        if a.get("user_id") == user_id and a.get("platform") == platform:
            return a
    return None


async def upsert_account(user_id: str, platform: str, config: dict) -> dict:
    """Create or update a platform account. Skips fields starting with '****'."""
    if platform not in VALID_PLATFORMS:
        raise ValueError(f"Plataforma invalida: {platform}")

    now = _now_iso()

    # Get existing to merge masked fields
    existing = await get_account(user_id, platform)
    existing_config = existing.get("config", {}) if existing else {}

    # Merge: skip fields that still have the masked value
    merged_config = {}
    for key, value in config.items():
        if isinstance(value, str) and value.startswith("****"):
            # Keep existing value
            merged_config[key] = existing_config.get(key, "")
        else:
            merged_config[key] = value

    status = _determine_status(merged_config, platform)

    account = {
        "user_id": user_id,
        "platform": platform,
        "config": merged_config,
        "status": status,
        "updated_at": now,
    }

    db = get_db()
    if db is not None:
        await db["platform_accounts"].update_one(
            {"user_id": user_id, "platform": platform},
            {"$set": account, "$setOnInsert": {"created_at": now}},
            upsert=True,
        )
    else:
        accounts = _load_accounts_json()
        found = False
        for i, a in enumerate(accounts):
            if a.get("user_id") == user_id and a.get("platform") == platform:
                account["created_at"] = a.get("created_at", now)
                accounts[i] = account
                found = True
                break
        if not found:
            account["created_at"] = now
            accounts.append(account)
        _save_accounts_json(accounts)

    # Return masked version
    account["config"] = _mask_config(merged_config, platform)
    return account


async def delete_account(user_id: str, platform: str) -> bool:
    """Delete a platform account."""
    db = get_db()
    if db is not None:
        result = await db["platform_accounts"].delete_one(
            {"user_id": user_id, "platform": platform}
        )
        return result.deleted_count > 0

    accounts = _load_accounts_json()
    new_accounts = [
        a for a in accounts
        if not (a.get("user_id") == user_id and a.get("platform") == platform)
    ]
    if len(new_accounts) < len(accounts):
        _save_accounts_json(new_accounts)
        return True
    return False


async def test_connection(user_id: str, platform: str) -> dict:
    """Test connection for a platform account. Returns {ok: bool, message: str}."""
    account = await get_account(user_id, platform)
    if not account:
        return {"ok": False, "message": "Cuenta no configurada"}

    config = account.get("config", {})

    try:
        if platform == "twitter":
            import tweepy
            auth = tweepy.OAuth1UserHandler(
                config.get("api_key", ""),
                config.get("api_secret", ""),
                config.get("access_token", ""),
                config.get("access_token_secret", ""),
            )
            api = tweepy.API(auth)
            user = api.verify_credentials()
            return {"ok": True, "message": f"Conectado como @{user.screen_name}"}

        elif platform == "meta":
            import httpx
            token = config.get("page_access_token", "")
            page_id = config.get("page_id", "")
            if not token or not page_id:
                return {"ok": False, "message": "Faltan Page ID o Page Access Token"}
            async with httpx.AsyncClient() as client:
                r = await client.get(
                    f"https://graph.facebook.com/v19.0/{page_id}",
                    params={"access_token": token, "fields": "name,id"},
                )
                if r.status_code == 200:
                    data = r.json()
                    return {"ok": True, "message": f"Conectado a pagina: {data.get('name', page_id)}"}
                return {"ok": False, "message": f"Error {r.status_code}: {r.text[:200]}"}

        elif platform == "instagram":
            import httpx
            # Instagram uses Meta's Graph API - needs a page access token from Meta config
            ig_id = config.get("business_account_id", "")
            if not ig_id:
                return {"ok": False, "message": "Falta Business Account ID"}
            # Try to get Meta account for token
            meta_account = await get_account(user_id, "meta")
            token = meta_account.get("config", {}).get("page_access_token", "") if meta_account else ""
            if not token:
                return {"ok": False, "message": "Requiere Page Access Token de Meta configurado"}
            async with httpx.AsyncClient() as client:
                r = await client.get(
                    f"https://graph.facebook.com/v19.0/{ig_id}",
                    params={"access_token": token, "fields": "username,id"},
                )
                if r.status_code == 200:
                    data = r.json()
                    return {"ok": True, "message": f"Conectado: @{data.get('username', ig_id)}"}
                return {"ok": False, "message": f"Error {r.status_code}: {r.text[:200]}"}

        elif platform == "email":
            import httpx
            api_key = config.get("api_key", "")
            if not api_key:
                return {"ok": False, "message": "Falta API Key"}
            async with httpx.AsyncClient() as client:
                r = await client.get(
                    "https://api.resend.com/domains",
                    headers={"Authorization": f"Bearer {api_key}"},
                )
                if r.status_code == 200:
                    return {"ok": True, "message": "API Key valida - conexion exitosa"}
                return {"ok": False, "message": f"Error {r.status_code}: API Key invalida"}

        elif platform == "telegram":
            import httpx
            token = config.get("bot_token", "")
            if not token:
                return {"ok": False, "message": "Falta Bot Token"}
            async with httpx.AsyncClient() as client:
                r = await client.get(f"https://api.telegram.org/bot{token}/getMe")
                if r.status_code == 200:
                    data = r.json()
                    bot_name = data.get("result", {}).get("username", "")
                    return {"ok": True, "message": f"Conectado: @{bot_name}"}
                return {"ok": False, "message": f"Error: Bot Token invalido"}

        elif platform == "youtube":
            import httpx
            api_key = config.get("api_key", "")
            channel_id = config.get("channel_id", "")
            if not api_key:
                return {"ok": False, "message": "Falta API Key"}
            async with httpx.AsyncClient() as client:
                params = {"part": "snippet", "key": api_key}
                if channel_id:
                    params["id"] = channel_id
                else:
                    params["mine"] = "true"
                r = await client.get(
                    "https://www.googleapis.com/youtube/v3/channels",
                    params=params,
                )
                if r.status_code == 200:
                    data = r.json()
                    items = data.get("items", [])
                    if items:
                        name = items[0].get("snippet", {}).get("title", channel_id)
                        return {"ok": True, "message": f"Canal: {name}"}
                    return {"ok": False, "message": "Canal no encontrado"}
                return {"ok": False, "message": f"Error {r.status_code}: {r.text[:200]}"}

        return {"ok": False, "message": f"Test no implementado para {platform}"}

    except Exception as e:
        return {"ok": False, "message": f"Error: {str(e)[:200]}"}
