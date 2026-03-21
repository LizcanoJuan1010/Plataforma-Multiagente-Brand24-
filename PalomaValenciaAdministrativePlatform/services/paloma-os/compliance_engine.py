"""
PalomaOS - Compliance Engine.
Motor de reglas fecha-dependientes para cumplimiento de Ley 996.
Evalua mensajes contra reglas activas (0 tokens, instantaneo).
Hot-reload del archivo compliance_rules.yaml.
"""
import re
from datetime import date, datetime, timezone
from pathlib import Path

import yaml

from config import BASE_DIR
from event_bus import emit


_RULES_PATH = BASE_DIR / "compliance_rules.yaml"


class ComplianceEngine:
    """Rule-based compliance checker with date-dependent rule activation."""

    def __init__(self):
        self._rules: list[dict] = []
        self._last_mtime: float = 0
        self._compiled_patterns: dict[str, re.Pattern] = {}
        self._load_rules()

    # ------------------------------------------------------------------
    # Rule loading with hot-reload
    # ------------------------------------------------------------------

    def _load_rules(self) -> None:
        """Load rules from YAML, reloading only if file changed."""
        try:
            mtime = _RULES_PATH.stat().st_mtime
        except OSError:
            print("[ComplianceEngine] compliance_rules.yaml no encontrado")
            return

        if mtime == self._last_mtime and self._rules:
            return

        with open(_RULES_PATH, "r", encoding="utf-8") as f:
            data = yaml.safe_load(f) or {}

        self._rules = data.get("rules", [])
        self._last_mtime = mtime

        # Pre-compile keyword patterns for each rule
        self._compiled_patterns.clear()
        for rule in self._rules:
            keywords = rule.get("blocked_keywords", [])
            if keywords:
                # Build regex alternation from keywords (case-insensitive)
                escaped = [re.escape(kw) for kw in keywords]
                pattern = re.compile("|".join(escaped), re.IGNORECASE)
                self._compiled_patterns[rule["id"]] = pattern

        print(f"[ComplianceEngine] {len(self._rules)} reglas cargadas")

    # ------------------------------------------------------------------
    # Active rules
    # ------------------------------------------------------------------

    def get_active_rules(self, check_date: date | None = None) -> list[dict]:
        """Return only rules active on the given date (default: today)."""
        self._load_rules()  # hot-reload check
        today = check_date or date.today()

        active = []
        for rule in self._rules:
            from_date = date.fromisoformat(rule.get("active_from", "2000-01-01"))
            until_date = date.fromisoformat(rule.get("active_until", "2099-12-31"))
            if from_date <= today <= until_date:
                active.append(rule)
        return active

    def get_upcoming_rule_changes(self, days_ahead: int = 14) -> list[dict]:
        """Rules activating or deactivating within the next N days."""
        self._load_rules()
        today = date.today()
        changes = []

        for rule in self._rules:
            from_date = date.fromisoformat(rule.get("active_from", "2000-01-01"))
            until_date = date.fromisoformat(rule.get("active_until", "2099-12-31"))

            days_to_activation = (from_date - today).days
            if 0 < days_to_activation <= days_ahead:
                changes.append({
                    "rule_id": rule["id"],
                    "rule_name": rule["name"],
                    "event": "activation",
                    "date": from_date.isoformat(),
                    "days_remaining": days_to_activation,
                    "severity": rule.get("severity", "info"),
                    "description": rule.get("description", ""),
                })

            days_to_deactivation = (until_date - today).days
            if 0 < days_to_deactivation <= days_ahead:
                changes.append({
                    "rule_id": rule["id"],
                    "rule_name": rule["name"],
                    "event": "deactivation",
                    "date": until_date.isoformat(),
                    "days_remaining": days_to_deactivation,
                    "severity": "info",
                    "description": f"Regla '{rule['name']}' deja de estar activa.",
                })

        changes.sort(key=lambda c: c["days_remaining"])
        return changes

    # ------------------------------------------------------------------
    # Message checking
    # ------------------------------------------------------------------

    def check_message(self, text: str, context: str = "general") -> list[dict]:
        """
        Check a message against all active rules.
        Returns list of violations (empty = compliant).
        Zero LLM tokens — purely rule-based.
        """
        self._load_rules()  # hot-reload
        active_rules = self.get_active_rules()
        violations = []

        for rule in active_rules:
            check_type = rule.get("check_type", "keyword_block")
            violation = None

            if check_type == "full_block":
                # Everything is blocked during this period
                violation = {
                    "rule_id": rule["id"],
                    "rule_name": rule["name"],
                    "severity": rule.get("severity", "critical"),
                    "description": rule.get("description", ""),
                    "matched_keywords": [],
                    "check_type": check_type,
                }
                # Also check if specific keywords make it worse
                pattern = self._compiled_patterns.get(rule["id"])
                if pattern:
                    matches = pattern.findall(text)
                    if matches:
                        violation["matched_keywords"] = list(set(m.lower() for m in matches))

            elif check_type == "keyword_block":
                pattern = self._compiled_patterns.get(rule["id"])
                if pattern:
                    matches = pattern.findall(text)
                    if matches:
                        violation = {
                            "rule_id": rule["id"],
                            "rule_name": rule["name"],
                            "severity": rule.get("severity", "warning"),
                            "description": rule.get("description", ""),
                            "matched_keywords": list(set(m.lower() for m in matches)),
                            "check_type": check_type,
                        }

            elif check_type == "time_window":
                # Check if current time is outside allowed window
                params = rule.get("params", {})
                start_h = params.get("allowed_start_hour", 0)
                end_h = params.get("allowed_end_hour", 24)
                # Use Colombia time (UTC-5)
                now_utc = datetime.now(timezone.utc)
                colombia_hour = (now_utc.hour - 5) % 24
                if colombia_hour < start_h or colombia_hour >= end_h:
                    violation = {
                        "rule_id": rule["id"],
                        "rule_name": rule["name"],
                        "severity": rule.get("severity", "warning"),
                        "description": rule.get("description", ""),
                        "matched_keywords": [],
                        "check_type": check_type,
                        "detail": f"Hora actual COT: {colombia_hour}:00 (permitido {start_h}:00-{end_h}:00)",
                    }

            if violation:
                violations.append(violation)

        emit("compliance_check", {"violations": len(violations), "context": context})
        return violations

    # ------------------------------------------------------------------
    # Summary for API
    # ------------------------------------------------------------------

    def get_rules_summary(self) -> dict:
        """Return summary for the compliance dashboard."""
        active = self.get_active_rules()
        upcoming = self.get_upcoming_rule_changes()

        return {
            "active_rules": [
                {
                    "id": r["id"],
                    "name": r["name"],
                    "description": r.get("description", ""),
                    "severity": r.get("severity", "info"),
                    "check_type": r.get("check_type", ""),
                    "active_from": r.get("active_from", ""),
                    "active_until": r.get("active_until", ""),
                }
                for r in active
            ],
            "upcoming_changes": upcoming,
            "total_active": len(active),
            "total_rules": len(self._rules),
        }
