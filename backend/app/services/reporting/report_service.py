"""Daily and monthly management report generation with optional Gemini narrative adapter."""

from calendar import monthrange
from datetime import date, datetime, timezone
import json
import logging
from typing import Any

import httpx
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.models.management_report import ManagementReport
from app.services.analytics.analytics_service import get_daily_analytics, get_monthly_analytics

logger = logging.getLogger("complaint_system.reporting")


def build_deterministic_narrative(metrics: dict[str, Any]) -> str:
    period_type = metrics.get("period_type", "daily")
    total = metrics.get("total_complaints", 0)
    unresolved = metrics.get("unresolved_complaints", 0)
    resolved = metrics.get("resolved_complaints", 0)
    safety = metrics.get("safety_flagged_count", 0)
    duplicates = metrics.get("possible_duplicate_count", 0)
    comp = metrics.get("comparison_with_previous_period", {})
    delta = comp.get("total_delta", 0)
    pct = comp.get("total_percent_change", 0.0)

    top_cats = sorted(metrics.get("category_distribution", {}).items(), key=lambda x: x[1], reverse=True)[:3]
    top_cat_str = ", ".join(f"{k} ({v})" for k, v in top_cats) if top_cats else "None"

    res_stats = metrics.get("resolution_time_stats", {})
    avg_res = res_stats.get("avg_hours")
    res_str = f"{avg_res} hours average" if avg_res is not None else "no resolved complaints in period"

    period_label = (
        metrics.get("date", "")
        if period_type == "daily"
        else f"{metrics.get('year')}-{int(metrics.get('month', 1)):02d}"
    )

    return (
        f"{period_type.capitalize()} Management Report ({period_label}): "
        f"{total} complaint(s) recorded ({delta:+d}, {pct:+.1f}% vs previous period). "
        f"Resolved: {resolved}; Unresolved in period: {unresolved}. "
        f"Safety-flagged: {safety}; Possible duplicates: {duplicates}. "
        f"Top categories: {top_cat_str}. "
        f"Resolution time: {res_str}."
    )


def _try_gemini_narrative(metrics: dict[str, Any], settings: Settings) -> tuple[str, str]:
    """Optional adapter that explains pre-calculated Python/SQL metrics using Gemini if enabled."""
    deterministic = build_deterministic_narrative(metrics)
    if not settings.ENABLE_GEMINI_REPORTING or not (settings.GEMINI_API_KEY or "").strip():
        return deterministic, "python_sql"

    prompt = (
        "Summarize the following pre-calculated college complaint analytics JSON in 3 concise, "
        "factual sentences. Do NOT invent any numbers or statistics not present in the JSON:\n"
        + json.dumps(metrics, default=str)
    )
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.GEMINI_MODEL}:generateContent?key={settings.GEMINI_API_KEY.strip()}"
    )
    try:
        with httpx.Client(timeout=10.0) as client:
            resp = client.post(
                url,
                json={"contents": [{"parts": [{"text": prompt}]}]},
            )
            resp.raise_for_status()
            data = resp.json()
            candidates = data.get("candidates", [])
            if candidates:
                parts = candidates[0].get("content", {}).get("parts", [])
                text = "".join(p.get("text", "") for p in parts).strip()
                if text:
                    return text, "python_sql+gemini_narrative"
    except Exception as exc:
        logger.warning("Optional Gemini narrative adapter failed; falling back to python_sql: %s", exc)

    return deterministic, "python_sql"


def generate_management_report(
    db: Session,
    report_type: str,
    target_date: date | None = None,
    year: int | None = None,
    month: int | None = None,
    generated_by_user_id: int | None = None,
    settings: Settings | None = None,
) -> ManagementReport:
    cfg = settings or get_settings()
    rtype = report_type.lower().strip()
    if rtype == "daily":
        day = target_date or datetime.now(timezone.utc).date()
        metrics = get_daily_analytics(db, target_date=day)
        period_start = day
        period_end = day
        title = f"Daily Complaint Management Report - {day.isoformat()}"
    elif rtype == "monthly":
        today = datetime.now(timezone.utc).date()
        y = year or today.year
        m = month or today.month
        _, last_day = monthrange(y, m)
        metrics = get_monthly_analytics(db, year=y, month=m)
        period_start = date(y, m, 1)
        period_end = date(y, m, last_day)
        title = f"Monthly Complaint Management Report - {y:04d}-{m:02d}"
    else:
        raise ValueError("report_type must be 'daily' or 'monthly'.")

    narrative, generator_mode = _try_gemini_narrative(metrics, cfg)

    report = ManagementReport(
        report_type=rtype,
        period_start=period_start,
        period_end=period_end,
        title=title,
        metrics_json=json.dumps(metrics, default=str),
        narrative_summary=narrative,
        generator_mode=generator_mode,
        generated_by_user_id=generated_by_user_id,
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return report
