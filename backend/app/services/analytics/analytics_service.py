"""SQLAlchemy and Pandas analytics service for complaint insights and period comparisons."""

from calendar import monthrange
from datetime import date, datetime, time, timedelta, timezone
from typing import Any

import pandas as pd
from sqlalchemy.orm import Session, joinedload

from app.core.constants import ComplaintStatus
from app.models.complaint import Complaint
from app.models.department import Department

UNRESOLVED_STATUSES = {
    ComplaintStatus.SUBMITTED.value,
    ComplaintStatus.UNDER_REVIEW.value,
    ComplaintStatus.ASSIGNED.value,
    ComplaintStatus.IN_PROGRESS.value,
    ComplaintStatus.REOPENED.value,
}


def _utc_range_for_dates(start_date: date, end_date: date) -> tuple[datetime, datetime]:
    start_dt = datetime.combine(start_date, time.min, tzinfo=timezone.utc)
    end_dt = datetime.combine(end_date + timedelta(days=1), time.min, tzinfo=timezone.utc)
    return start_dt, end_dt


def _load_complaints_dataframe(db: Session, start_dt: datetime, end_dt: datetime) -> pd.DataFrame:
    rows = (
        db.query(Complaint)
        .options(joinedload(Complaint.department))
        .filter(Complaint.created_at >= start_dt, Complaint.created_at < end_dt)
        .all()
    )
    if not rows:
        return pd.DataFrame(
            columns=[
                "id",
                "category",
                "severity",
                "status",
                "department_name",
                "normalized_text",
                "possible_duplicate",
                "safety_flagged",
                "needs_human_review",
                "created_at",
                "resolved_at",
                "resolution_hours",
            ]
        )

    records: list[dict[str, Any]] = []
    for c in rows:
        created = c.created_at if c.created_at.tzinfo else c.created_at.replace(tzinfo=timezone.utc)
        resolved = None
        res_hours = None
        if c.resolved_at is not None:
            resolved = c.resolved_at if c.resolved_at.tzinfo else c.resolved_at.replace(tzinfo=timezone.utc)
            res_hours = round(max((resolved - created).total_seconds() / 3600.0, 0.0), 2)
        records.append(
            {
                "id": c.id,
                "category": c.category,
                "severity": c.severity.value if hasattr(c.severity, "value") else str(c.severity),
                "status": c.status.value if hasattr(c.status, "value") else str(c.status),
                "department_name": c.department.name if c.department else "Unassigned",
                "normalized_text": c.normalized_text,
                "possible_duplicate": bool(c.possible_duplicate),
                "safety_flagged": bool(c.safety_flagged),
                "needs_human_review": bool(c.needs_human_review),
                "created_at": created,
                "resolved_at": resolved,
                "resolution_hours": res_hours,
            }
        )
    return pd.DataFrame(records)


def _compute_period_summary(df: pd.DataFrame) -> dict[str, Any]:
    total = int(len(df))
    if total == 0:
        return {
            "total_complaints": 0,
            "unresolved_complaints": 0,
            "resolved_complaints": 0,
            "safety_flagged_count": 0,
            "possible_duplicate_count": 0,
            "needs_human_review_count": 0,
            "category_distribution": {},
            "severity_distribution": {},
            "status_distribution": {},
            "department_distribution": {},
            "resolution_time_stats": {
                "resolved_count": 0,
                "avg_hours": None,
                "median_hours": None,
                "min_hours": None,
                "max_hours": None,
            },
            "recurring_patterns": [],
        }

    unresolved = int(df["status"].isin(UNRESOLVED_STATUSES).sum())
    resolved_count = int((df["status"] == ComplaintStatus.RESOLVED.value).sum())
    safety_count = int(df["safety_flagged"].sum())
    dup_count = int(df["possible_duplicate"].sum())
    review_count = int(df["needs_human_review"].sum())

    cat_dist = {str(k): int(v) for k, v in df["category"].value_counts().items()}
    sev_dist = {str(k): int(v) for k, v in df["severity"].value_counts().items()}
    status_dist = {str(k): int(v) for k, v in df["status"].value_counts().items()}
    dept_dist = {str(k): int(v) for k, v in df["department_name"].value_counts().items()}

    res_series = df["resolution_hours"].dropna()
    if len(res_series) > 0:
        res_stats = {
            "resolved_count": int(len(res_series)),
            "avg_hours": round(float(res_series.mean()), 2),
            "median_hours": round(float(res_series.median()), 2),
            "min_hours": round(float(res_series.min()), 2),
            "max_hours": round(float(res_series.max()), 2),
        }
    else:
        res_stats = {
            "resolved_count": 0,
            "avg_hours": None,
            "median_hours": None,
            "min_hours": None,
            "max_hours": None,
        }

    # Recurring complaint patterns: repeated normalized texts or high-frequency category+text clusters
    text_counts = (
        df.groupby(["normalized_text", "category"])["id"]
        .count()
        .reset_index(name="occurrences")
        .sort_values(by="occurrences", ascending=False)
    )
    recurring = [
        {
            "pattern": row["normalized_text"][:120],
            "category": row["category"],
            "occurrences": int(row["occurrences"]),
        }
        for _, row in text_counts[text_counts["occurrences"] >= 2].head(10).iterrows()
    ]

    return {
        "total_complaints": total,
        "unresolved_complaints": unresolved,
        "resolved_complaints": resolved_count,
        "safety_flagged_count": safety_count,
        "possible_duplicate_count": dup_count,
        "needs_human_review_count": review_count,
        "category_distribution": cat_dist,
        "severity_distribution": sev_dist,
        "status_distribution": status_dist,
        "department_distribution": dept_dist,
        "resolution_time_stats": res_stats,
        "recurring_patterns": recurring,
    }


def _compute_comparison(current_total: int, previous_total: int, current_unresolved: int, previous_unresolved: int) -> dict[str, Any]:
    delta = current_total - previous_total
    pct_change = round((delta / previous_total) * 100.0, 2) if previous_total > 0 else (100.0 if current_total > 0 else 0.0)
    return {
        "previous_total_complaints": previous_total,
        "total_delta": delta,
        "total_percent_change": pct_change,
        "previous_unresolved_complaints": previous_unresolved,
        "unresolved_delta": current_unresolved - previous_unresolved,
    }


def get_daily_analytics(db: Session, target_date: date | None = None) -> dict[str, Any]:
    day = target_date or datetime.now(timezone.utc).date()
    prev_day = day - timedelta(days=1)

    cur_start, cur_end = _utc_range_for_dates(day, day)
    prev_start, prev_end = _utc_range_for_dates(prev_day, prev_day)

    cur_df = _load_complaints_dataframe(db, cur_start, cur_end)
    prev_df = _load_complaints_dataframe(db, prev_start, prev_end)

    cur_summary = _compute_period_summary(cur_df)
    prev_summary = _compute_period_summary(prev_df)

    # Also include system-wide open backlog count for operational context
    total_open_backlog = (
        db.query(Complaint)
        .filter(Complaint.status.in_([ComplaintStatus(s) for s in UNRESOLVED_STATUSES]))
        .count()
    )

    return {
        "period_type": "daily",
        "date": day.isoformat(),
        "previous_date": prev_day.isoformat(),
        **cur_summary,
        "system_open_backlog": int(total_open_backlog),
        "comparison_with_previous_period": _compute_comparison(
            cur_summary["total_complaints"],
            prev_summary["total_complaints"],
            cur_summary["unresolved_complaints"],
            prev_summary["unresolved_complaints"],
        ),
    }


def get_monthly_analytics(db: Session, year: int | None = None, month: int | None = None) -> dict[str, Any]:
    today = datetime.now(timezone.utc).date()
    y = year or today.year
    m = month or today.month

    _, last_day = monthrange(y, m)
    start_date = date(y, m, 1)
    end_date = date(y, m, last_day)

    if m == 1:
        prev_y, prev_m = y - 1, 12
    else:
        prev_y, prev_m = y, m - 1
    _, prev_last_day = monthrange(prev_y, prev_m)
    prev_start_date = date(prev_y, prev_m, 1)
    prev_end_date = date(prev_y, prev_m, prev_last_day)

    cur_start, cur_end = _utc_range_for_dates(start_date, end_date)
    prev_start, prev_end = _utc_range_for_dates(prev_start_date, prev_end_date)

    cur_df = _load_complaints_dataframe(db, cur_start, cur_end)
    prev_df = _load_complaints_dataframe(db, prev_start, prev_end)

    cur_summary = _compute_period_summary(cur_df)
    prev_summary = _compute_period_summary(prev_df)

    daily_counts: dict[str, int] = {}
    if len(cur_df) > 0:
        cur_df["day_str"] = cur_df["created_at"].dt.strftime("%Y-%m-%d")
        daily_counts = {str(k): int(v) for k, v in cur_df["day_str"].value_counts().sort_index().items()}

    # Department breakdown including active departments with zero complaints
    dept_names = [d.name for d in db.query(Department).filter(Department.is_active.is_(True)).all()]
    full_dept_dist = {name: cur_summary["department_distribution"].get(name, 0) for name in dept_names}
    for name, cnt in cur_summary["department_distribution"].items():
        if name not in full_dept_dist:
            full_dept_dist[name] = cnt

    return {
        "period_type": "monthly",
        "year": y,
        "month": m,
        "period_start": start_date.isoformat(),
        "period_end": end_date.isoformat(),
        "previous_period": f"{prev_y:04d}-{prev_m:02d}",
        **cur_summary,
        "department_distribution": full_dept_dist,
        "daily_trend": daily_counts,
        "comparison_with_previous_period": _compute_comparison(
            cur_summary["total_complaints"],
            prev_summary["total_complaints"],
            cur_summary["unresolved_complaints"],
            prev_summary["unresolved_complaints"],
        ),
    }
