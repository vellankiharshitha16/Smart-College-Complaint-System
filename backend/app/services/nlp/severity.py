"""Explainable rule-based severity detection engine.

Severity is strictly independent from sentiment.
This engine performs operational triage only and does not provide medical or legal assessments.
"""

from dataclasses import dataclass, field
import json
import re
from sqlalchemy.orm import Session

from app.core.constants import SeverityLevel
from app.database.init_db import get_default_severity_rules
from app.models.system_rule import SystemRule


@dataclass
class SeverityAssessment:
    severity: SeverityLevel
    reason: str
    matched_rules: list[str] = field(default_factory=list)
    safety_indicator_triggered: bool = False
    escalation_threshold_hours: int = 24
    needs_human_review: bool = False


def load_severity_rules(db: Session | None = None) -> dict:
    if db is not None:
        record = db.query(SystemRule).filter(SystemRule.rule_key == "severity_rules").first()
        if record:
            try:
                loaded = json.loads(record.payload_json)
                if isinstance(loaded, dict):
                    return loaded
            except json.JSONDecodeError:
                pass
    return get_default_severity_rules()


_NEGATION_PREFIX_RE = re.compile(r"(?:^|\b)(?:no|not|without|never|false)\s+(?:a\s+|an\s+|any\s+)?$")
_DRILL_SUFFIX_RE = re.compile(r"^\s+(?:drill|drills|alarm|safety\s+drill|awareness|exercise)\b")


def _find_matching_keywords(text_lower: str, keywords: list[str], ignore_negated: bool = False) -> list[str]:
    matches: list[str] = []
    for kw in keywords:
        token = kw.strip().lower()
        if not token:
            continue
        pattern = r"\b" + re.escape(token) + r"\b"
        matched_active = False
        for match in re.finditer(pattern, text_lower):
            if ignore_negated:
                prefix = text_lower[max(0, match.start() - 24) : match.start()]
                suffix = text_lower[match.end() : match.end() + 24]
                if _NEGATION_PREFIX_RE.search(prefix) or _DRILL_SUFFIX_RE.match(suffix):
                    continue
            matched_active = True
            break
        if matched_active:
            matches.append(token)
    return matches


def assess_severity(
    raw_text: str,
    category: str,
    db: Session | None = None,
    rules_override: dict | None = None,
) -> SeverityAssessment:
    """Assess complaint severity deterministically from safety and operational rules."""
    rules = rules_override or load_severity_rules(db)
    text_lower = raw_text.lower()

    thresholds = rules.get("escalation_thresholds_hours", {})
    safety_keywords = rules.get("safety_critical_keywords", [])
    high_keywords = rules.get("high_severity_keywords", [])
    medium_keywords = rules.get("medium_severity_keywords", [])
    low_keywords = rules.get("low_severity_keywords", [])
    safety_categories = set(rules.get("safety_categories_boost", []))

    matched_safety = _find_matching_keywords(text_lower, safety_keywords, ignore_negated=True)
    matched_high = _find_matching_keywords(text_lower, high_keywords)
    matched_medium = _find_matching_keywords(text_lower, medium_keywords)
    matched_low = _find_matching_keywords(text_lower, low_keywords)

    if matched_safety:
        matched_rules = [f"safety_indicator:{kw}" for kw in matched_safety]
        hours = int(thresholds.get("Critical", 2))
        return SeverityAssessment(
            severity=SeverityLevel.CRITICAL,
            reason=(
                "Safety-related indicator(s) detected ("
                + ", ".join(matched_safety)
                + "). Flagged for immediate escalation and urgent human review."
            ),
            matched_rules=matched_rules,
            safety_indicator_triggered=True,
            escalation_threshold_hours=hours,
            needs_human_review=True,
        )

    if matched_high:
        matched_rules = [f"high_indicator:{kw}" for kw in matched_high]
        if category in safety_categories and len(matched_high) >= 2:
            hours = int(thresholds.get("Critical", 2))
            return SeverityAssessment(
                severity=SeverityLevel.CRITICAL,
                reason=(
                    f"Multiple high-risk indicators ({', '.join(matched_high)}) in safety-sensitive "
                    f"category '{category}'. Flagged for urgent human review."
                ),
                matched_rules=matched_rules + [f"safety_category:{category}"],
                safety_indicator_triggered=True,
                escalation_threshold_hours=hours,
                needs_human_review=True,
            )
        hours = int(thresholds.get("High", 12))
        return SeverityAssessment(
            severity=SeverityLevel.HIGH,
            reason="High-severity operational indicator(s) detected: " + ", ".join(matched_high) + ".",
            matched_rules=matched_rules,
            safety_indicator_triggered=False,
            escalation_threshold_hours=hours,
            needs_human_review=False,
        )

    if matched_medium:
        matched_rules = [f"medium_indicator:{kw}" for kw in matched_medium]
        hours = int(thresholds.get("Medium", 24))
        return SeverityAssessment(
            severity=SeverityLevel.MEDIUM,
            reason="Service disruption or quality indicator(s) detected: " + ", ".join(matched_medium) + ".",
            matched_rules=matched_rules,
            safety_indicator_triggered=False,
            escalation_threshold_hours=hours,
            needs_human_review=False,
        )

    if matched_low:
        matched_rules = [f"low_indicator:{kw}" for kw in matched_low]
        hours = int(thresholds.get("Low", 72))
        return SeverityAssessment(
            severity=SeverityLevel.LOW,
            reason="Routine inquiry or minor indicator(s) detected: " + ", ".join(matched_low) + ".",
            matched_rules=matched_rules,
            safety_indicator_triggered=False,
            escalation_threshold_hours=hours,
            needs_human_review=False,
        )

    hours = int(thresholds.get("Medium", 24))
    return SeverityAssessment(
        severity=SeverityLevel.MEDIUM,
        reason="No explicit critical/high/low keyword matched; defaulted to Medium for standard triage.",
        matched_rules=["default_triage:medium"],
        safety_indicator_triggered=False,
        escalation_threshold_hours=hours,
        needs_human_review=False,
    )
