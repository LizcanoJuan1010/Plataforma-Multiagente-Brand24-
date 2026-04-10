"""
Terra API client - https://docs.tryterra.co
Unified wearables aggregator: Apple HealthKit (via mobile SDK), Whoop, Garmin,
Fitbit, Oura, Polar, etc. One OAuth flow + webhooks for near-real-time data.

Used by features.salud.wearables to ingest health data from Apple Watch and Whoop.
"""
from __future__ import annotations

import hmac
import hashlib
import json
import logging
from typing import Any

import httpx

from config import TERRA_API_KEY, TERRA_DEV_ID, TERRA_WEBHOOK_SECRET

log = logging.getLogger("terra_client")

TERRA_BASE_URL = "https://api.tryterra.co/v2"


class TerraClientError(Exception):
    """Raised when Terra API returns a non-success response."""


def _headers() -> dict[str, str]:
    return {
        "x-api-key": TERRA_API_KEY,
        "dev-id": TERRA_DEV_ID,
        "Content-Type": "application/json",
    }


def is_configured() -> bool:
    return bool(TERRA_API_KEY and TERRA_DEV_ID)


async def generate_widget_session(
    reference_id: str,
    providers: list[str] | None = None,
    auth_success_redirect_url: str | None = None,
    auth_failure_redirect_url: str | None = None,
    language: str = "es",
) -> dict[str, Any]:
    """
    Generates a Terra Connect Widget session URL.

    `reference_id` is your internal user_id (Terra echoes it back in webhooks).
    `providers` filters which wearables to show; defaults to APPLE + WHOOP.
    Returns: {"url": "...", "session_id": "..."}
    """
    if not is_configured():
        raise TerraClientError("Terra API not configured (TERRA_API_KEY/TERRA_DEV_ID missing)")

    providers = providers or ["APPLE", "WHOOP"]
    payload: dict[str, Any] = {
        "reference_id": reference_id,
        "providers": ",".join(providers),
        "language": language,
    }
    if auth_success_redirect_url:
        payload["auth_success_redirect_url"] = auth_success_redirect_url
    if auth_failure_redirect_url:
        payload["auth_failure_redirect_url"] = auth_failure_redirect_url

    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.post(
            f"{TERRA_BASE_URL}/auth/generateWidgetSession",
            headers=_headers(),
            json=payload,
        )
    if r.status_code >= 300:
        log.error("Terra widget session failed: %s %s", r.status_code, r.text)
        raise TerraClientError(f"Terra widget session failed: {r.status_code}")
    return r.json()


async def get_user_info(terra_user_id: str) -> dict[str, Any]:
    """Returns Terra user metadata (provider, scopes, last_webhook_update)."""
    if not is_configured():
        raise TerraClientError("Terra API not configured")
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.get(
            f"{TERRA_BASE_URL}/userInfo",
            headers=_headers(),
            params={"user_id": terra_user_id},
        )
    if r.status_code >= 300:
        raise TerraClientError(f"Terra userInfo failed: {r.status_code}")
    return r.json()


async def deauthenticate_user(terra_user_id: str) -> bool:
    """Disconnects a Terra user. Returns True on success."""
    if not is_configured():
        raise TerraClientError("Terra API not configured")
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.delete(
            f"{TERRA_BASE_URL}/auth/deauthenticateUser",
            headers=_headers(),
            params={"user_id": terra_user_id},
        )
    return r.status_code < 300


async def request_historical(
    terra_user_id: str,
    data_type: str,
    start_date: str,
    end_date: str,
) -> dict[str, Any]:
    """
    Requests a backfill of historical data. data_type in:
    {body, daily, sleep, activity, nutrition, athlete, menstruation}
    Terra delivers the data asynchronously via webhook.
    """
    if not is_configured():
        raise TerraClientError("Terra API not configured")
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.get(
            f"{TERRA_BASE_URL}/{data_type}",
            headers=_headers(),
            params={
                "user_id": terra_user_id,
                "start_date": start_date,
                "end_date": end_date,
                "to_webhook": "true",
            },
        )
    if r.status_code >= 300:
        raise TerraClientError(f"Terra historical {data_type} failed: {r.status_code}")
    return r.json()


def verify_webhook_signature(raw_body: bytes, signature_header: str | None) -> bool:
    """
    Verifies the `terra-signature` header. Format: "t=<timestamp>,v1=<hmac_hex>".
    Computes HMAC-SHA256 over `<timestamp>.<raw_body>` keyed with TERRA_WEBHOOK_SECRET.
    """
    if not TERRA_WEBHOOK_SECRET:
        log.warning("TERRA_WEBHOOK_SECRET not set — skipping webhook signature verification")
        return True
    if not signature_header:
        return False
    try:
        parts = dict(p.split("=", 1) for p in signature_header.split(","))
        ts = parts.get("t")
        sig = parts.get("v1")
        if not ts or not sig:
            return False
        signed = f"{ts}.{raw_body.decode('utf-8')}".encode("utf-8")
        expected = hmac.new(
            TERRA_WEBHOOK_SECRET.encode("utf-8"),
            signed,
            hashlib.sha256,
        ).hexdigest()
        return hmac.compare_digest(expected, sig)
    except Exception as e:
        log.error("Error verifying Terra signature: %s", e)
        return False
