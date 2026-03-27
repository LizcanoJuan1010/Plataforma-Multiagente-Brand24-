"""
PalomaOS - Compliance Nightly Audit.
Re-evalua mensajes enviados en las ultimas 24h contra las reglas actuales.
Detecta violaciones retroactivas (reglas que se activaron despues del envio).
"""
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

from features.activity_log import log_activity_start, log_activity_end
from config import BASE_DIR
from db import get_db
from features.alerts import create_alert
from features.compliance_engine import ComplianceEngine

_AUDIT_DIR = BASE_DIR / "compliance_audit_data"


async def _get_recent_audit_entries(hours: int = 24) -> list[dict]:
    """Fetch audit entries from the last N hours."""
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat()

    db = get_db()
    if db is not None:
        cursor = db["wa_audit"].find(
            {"timestamp": {"$gte": cutoff}},
        ).sort("timestamp", -1).limit(500)
        return await cursor.to_list(length=500)

    # JSON fallback
    entries = []
    audit_dir = BASE_DIR / "whatsapp_data" / "audit"
    if not audit_dir.exists():
        return entries
    for fpath in sorted(audit_dir.glob("*.json"), reverse=True)[:2]:
        try:
            with open(fpath, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, list):
                    for entry in data:
                        if entry.get("timestamp", "") >= cutoff:
                            entries.append(entry)
        except (json.JSONDecodeError, OSError):
            continue
    return entries


async def _save_audit_result(result: dict) -> None:
    """Save audit result to database."""
    db = get_db()
    if db is not None:
        await db["compliance_audit_log"].insert_one(result)
        return

    # JSON fallback
    _AUDIT_DIR.mkdir(exist_ok=True)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    filepath = _AUDIT_DIR / f"audit_{today}.json"
    existing = []
    if filepath.exists():
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                existing = json.load(f)
        except (json.JSONDecodeError, OSError):
            existing = []
    existing.append(result)
    with open(filepath, "w", encoding="utf-8") as f:
        json.dump(existing, f, ensure_ascii=False, indent=2)


async def run_nightly_audit(engine: ComplianceEngine) -> dict:
    """
    Main audit function. Called by the scheduler at 2 AM COT.
    1. Fetches sent messages from the last 24h
    2. Re-checks them against current active rules
    3. Flags retroactive violations
    4. Creates alerts for upcoming rule changes
    """
    aid = await log_activity_start("compliance_audit", "Auditoria de Compliance", "nightly_audit")
    violations_found = 0
    messages_checked = 0
    flagged_messages = []

    try:
        # Step 1: Get recent messages
        entries = await _get_recent_audit_entries(hours=24)
        messages_checked = len(entries)

        # Step 2: Check each message against current rules
        for entry in entries:
            content = entry.get("message_content", "")
            if not content:
                continue

            # Only check messages that were originally approved
            original_verdict = entry.get("compliance_verdict", "APROBADO")
            if original_verdict == "RECHAZADO":
                continue

            violations = engine.check_message(content)
            if violations:
                # Check if any are new (not the same as original check)
                critical_violations = [v for v in violations if v["severity"] == "critical"]
                if critical_violations:
                    violations_found += 1
                    flagged = {
                        "original_timestamp": entry.get("timestamp", ""),
                        "recipient": entry.get("recipient", "unknown"),
                        "feature": entry.get("feature", "unknown"),
                        "message_preview": content[:100],
                        "violations": critical_violations,
                        "original_verdict": original_verdict,
                    }
                    flagged_messages.append(flagged)

                    # Create alert for each critical retroactive violation
                    await create_alert(
                        agent_id="compliance_audit",
                        agent_name="Auditoria de Compliance",
                        title=f"Violacion retroactiva: {critical_violations[0]['rule_name']}",
                        message=(
                            f"Mensaje enviado a {entry.get('recipient', '?')} "
                            f"a las {entry.get('timestamp', '?')} "
                            f"podria violar la regla '{critical_violations[0]['rule_name']}' "
                            f"que esta activa actualmente.\n\n"
                            f"Preview: {content[:150]}..."
                        ),
                        severity="warning",
                        category="compliance",
                    )

        # Step 3: Check upcoming rule changes and alert
        upcoming = engine.get_upcoming_rule_changes(days_ahead=7)
        for change in upcoming:
            if change["days_remaining"] in [7, 3, 1]:
                await create_alert(
                    agent_id="compliance_audit",
                    agent_name="Auditoria de Compliance",
                    title=f"Regla por activarse: {change['rule_name']}",
                    message=(
                        f"En {change['days_remaining']} dia(s) se "
                        f"{'activa' if change['event'] == 'activation' else 'desactiva'}: "
                        f"{change['rule_name']}\n\n"
                        f"{change['description']}"
                    ),
                    severity=change.get("severity", "info"),
                    category="compliance",
                )

        # Step 4: Save audit result
        result = {
            "id": uuid4().hex[:12],
            "date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "messages_checked": messages_checked,
            "violations_found": violations_found,
            "flagged_messages": flagged_messages,
            "upcoming_changes": len(upcoming),
        }
        await _save_audit_result(result)

        print(
            f"[ComplianceAudit] Auditoria completada: "
            f"{messages_checked} mensajes revisados, "
            f"{violations_found} violaciones encontradas"
        )

        await log_activity_end(aid, "success", {
            "messages_checked": messages_checked,
            "violations_found": violations_found,
        })
        return result
    except Exception as e:
        await log_activity_end(aid, "error", error=str(e))
        raise


async def get_latest_audit() -> dict | None:
    """Get the most recent audit result."""
    db = get_db()
    if db is not None:
        doc = await db["compliance_audit_log"].find_one(
            sort=[("timestamp", -1)]
        )
        if doc:
            doc.pop("_id", None)
            return doc
        return None

    # JSON fallback
    _AUDIT_DIR.mkdir(exist_ok=True)
    files = sorted(_AUDIT_DIR.glob("audit_*.json"), reverse=True)
    if not files:
        return None
    try:
        with open(files[0], "r", encoding="utf-8") as f:
            data = json.load(f)
            if isinstance(data, list) and data:
                return data[-1]
    except (json.JSONDecodeError, OSError):
        pass
    return None


async def get_audit_history(limit: int = 10) -> list[dict]:
    """List recent audit results, newest first."""
    db = get_db()
    if db is not None:
        cursor = db["compliance_audit_log"].find(
            {}, {"_id": 0}
        ).sort("timestamp", -1).limit(limit)
        return await cursor.to_list(length=limit)

    # JSON fallback
    _AUDIT_DIR.mkdir(exist_ok=True)
    items = []
    for fpath in sorted(_AUDIT_DIR.glob("audit_*.json"), reverse=True)[:limit]:
        try:
            with open(fpath, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, list):
                    items.extend(data)
                else:
                    items.append(data)
        except (json.JSONDecodeError, OSError):
            continue
    items.sort(key=lambda x: x.get("timestamp", ""), reverse=True)
    return items[:limit]
