"""Deterministic, admin-editable Python recommendation service."""

from dataclasses import dataclass
import json
from sqlalchemy.orm import Session

from app.core.constants import SeverityLevel
from app.database.init_db import get_default_recommendation_rules
from app.models.system_rule import SystemRule


@dataclass
class RecommendationOutput:
    category: str
    severity: SeverityLevel
    department_name: str
    rule_code: str
    recommended_actions: list[str]
    guidance_summary: str


def load_recommendation_rules(db: Session | None = None) -> dict:
    if db is not None:
        record = db.query(SystemRule).filter(SystemRule.rule_key == "recommendation_rules").first()
        if record:
            try:
                loaded = json.loads(record.payload_json)
                if isinstance(loaded, dict):
                    return loaded
            except json.JSONDecodeError:
                pass
    return get_default_recommendation_rules()


def generate_recommendation(
    category: str,
    severity: SeverityLevel,
    department_name: str,
    is_low_confidence: bool = False,
    is_possible_duplicate: bool = False,
    safety_triggered: bool = False,
    db: Session | None = None,
) -> RecommendationOutput:
    rules = load_recommendation_rules(db)
    category_actions: dict[str, list[str]] = rules.get("category_actions", {})
    severity_prefixes: dict[str, str] = rules.get("severity_prefixes", {})

    actions = list(
        category_actions.get(
            category,
            [
                "Review complaint details and verify affected location.",
                "Assign to an appropriate department staff member.",
                "Record findings and resolution steps in complaint notes.",
            ],
        )
    )

    if safety_triggered:
        actions.insert(0, "Safety indicator triggered: perform immediate human triage and escalate to safety lead.")
    if is_low_confidence:
        actions.append("Automated category confidence is low: verify department routing during human review.")
    if is_possible_duplicate:
        actions.append("Possible duplicate detected: review linked similar complaints without deleting records.")

    prefix = severity_prefixes.get(severity.value, "Follow standard departmental triage workflow.")
    summary = f"[{severity.value}] Route to {department_name} ({category}). {prefix}"
    rule_code = f"{category.lower().replace(' / ', '_').replace(' ', '_')}__{severity.value.lower()}"

    return RecommendationOutput(
        category=category,
        severity=severity,
        department_name=department_name,
        rule_code=rule_code,
        recommended_actions=actions,
        guidance_summary=summary,
    )
