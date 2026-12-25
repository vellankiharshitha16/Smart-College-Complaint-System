"""Tests for analytics, daily/monthly reports, department management, and NLP evaluation endpoint."""

from datetime import datetime, timezone
from tests.conftest import login_headers


def test_analytics_reports_departments_and_nlp_eval(test_context):
    client = test_context["client"]
    admin_headers = login_headers(client, "admin@test.edu", "AdminPass123!")

    # Register student & submit 2 complaints
    client.post(
        "/api/auth/register",
        json={"full_name": "Analytics Student", "email": "astud@student.edu", "password": "Password123!"},
    )
    s_headers = login_headers(client, "astud@student.edu", "Password123!")

    c1 = client.post(
        "/api/complaints",
        headers=s_headers,
        json={"complaint_text": "Library reading room is too noisy and AC is not working"},
    ).json()
    client.post(
        "/api/complaints",
        headers=s_headers,
        json={"complaint_text": "Library reading room is too noisy and AC is not working"},
    )

    # Resolve first complaint to verify resolution-time analytics
    client.patch(
        f"/api/complaints/{c1['id']}/status",
        headers=admin_headers,
        json={"status": "Resolved", "resolution_notes": "Addressed noise and AC."},
    )

    today = datetime.now(timezone.utc).date()
    daily = client.get(f"/api/admin/analytics/daily?target_date={today.isoformat()}", headers=admin_headers)
    assert daily.status_code == 200, daily.text
    daily_data = daily.json()
    assert daily_data["total_complaints"] == 2
    assert daily_data["resolved_complaints"] == 1
    assert daily_data["unresolved_complaints"] == 1
    assert daily_data["possible_duplicate_count"] == 1
    assert daily_data["resolution_time_stats"]["resolved_count"] == 1
    assert len(daily_data["recurring_patterns"]) >= 1

    monthly = client.get(
        f"/api/admin/analytics/monthly?year={today.year}&month={today.month}",
        headers=admin_headers,
    )
    assert monthly.status_code == 200, monthly.text
    assert monthly.json()["total_complaints"] == 2

    # Generate daily and monthly reports without Gemini
    rep_daily = client.post(
        "/api/admin/reports/generate",
        headers=admin_headers,
        json={"report_type": "daily", "target_date": today.isoformat()},
    )
    assert rep_daily.status_code == 201, rep_daily.text
    assert rep_daily.json()["generator_mode"] == "python_sql"

    rep_monthly = client.post(
        "/api/admin/reports/generate",
        headers=admin_headers,
        json={"report_type": "monthly", "year": today.year, "month": today.month},
    )
    assert rep_monthly.status_code == 201, rep_monthly.text

    reports = client.get("/api/admin/reports", headers=admin_headers)
    assert reports.status_code == 200
    assert len(reports.json()) == 2

    # Admin can create a custom department
    new_dept = client.post(
        "/api/admin/departments",
        headers=admin_headers,
        json={
            "name": "Sports & Recreation",
            "code": "SPORTS",
            "description": "Campus sports complex maintenance",
            "escalation_hours": 36,
        },
    )
    assert new_dept.status_code == 201, new_dept.text

    # NLP evaluation endpoint returns real grouped CV metrics
    eval_resp = client.get("/api/admin/nlp/evaluation", headers=admin_headers)
    assert eval_resp.status_code == 200
    eval_json = eval_resp.json()
    assert eval_json["dataset_stats"]["original_rows"] == 840
    assert "tfidf_logistic_regression" in eval_json["models"]
    assert "tfidf_linear_svm" in eval_json["models"]


def test_optional_defaults_and_exact_analytics_period_calculations(test_context):
    from datetime import datetime, timedelta, timezone
    from app.core.config import Settings
    from app.core.constants import ComplaintStatus
    from app.models.complaint import Complaint
    from app.services.reporting.report_service import generate_management_report

    # Confirm Gemini, Scheduler, Email are disabled by default and no college email domain is assumed
    default_cfg = Settings(
        _env_file=None,
        JWT_SECRET_KEY="",
    )
    assert default_cfg.ENABLE_GEMINI_REPORTING is False
    assert default_cfg.ENABLE_SCHEDULER is False
    assert default_cfg.ENABLE_EMAIL_NOTIFICATIONS is False
    assert default_cfg.GEMINI_API_KEY is None
    assert default_cfg.ALLOWED_EMAIL_DOMAINS == ""

    client = test_context["client"]
    session_factory = test_context["session_factory"]
    admin_headers = login_headers(client, "admin@test.edu", "AdminPass123!")

    client.post(
        "/api/auth/register",
        json={"full_name": "Exact Student", "email": "exact@student.edu", "password": "Password123!"},
    )
    s_headers = login_headers(client, "exact@student.edu", "Password123!")

    c1 = client.post(
        "/api/complaints",
        headers=s_headers,
        json={"complaint_text": "Campus bus arrives late every morning"},
    ).json()
    c2 = client.post(
        "/api/complaints",
        headers=s_headers,
        json={"complaint_text": "Mess food quality is unhygienic today"},
    ).json()
    c_prev = client.post(
        "/api/complaints",
        headers=s_headers,
        json={"complaint_text": "Library books are outdated"},
    ).json()

    now = datetime.now(timezone.utc)
    today = now.date()
    yesterday = today - timedelta(days=1)

    with session_factory() as db:
        row1 = db.query(Complaint).filter(Complaint.id == c1["id"]).first()
        row2 = db.query(Complaint).filter(Complaint.id == c2["id"]).first()
        row_prev = db.query(Complaint).filter(Complaint.id == c_prev["id"]).first()

        # Place row1 & row2 today with exact 2.0h and 4.0h resolution times
        row1.created_at = now - timedelta(hours=4)
        row1.resolved_at = now - timedelta(hours=2)
        row1.status = ComplaintStatus.RESOLVED

        row2.created_at = now - timedelta(hours=5)
        row2.resolved_at = now - timedelta(hours=1)
        row2.status = ComplaintStatus.RESOLVED

        # Place row_prev yesterday unresolved
        row_prev.created_at = datetime.combine(yesterday, datetime.min.time(), tzinfo=timezone.utc) + timedelta(hours=10)
        row_prev.resolved_at = None
        db.commit()

    daily = client.get(f"/api/admin/analytics/daily?target_date={today.isoformat()}", headers=admin_headers).json()
    assert daily["total_complaints"] == 2
    assert daily["resolved_complaints"] == 2
    assert daily["unresolved_complaints"] == 0
    assert daily["resolution_time_stats"]["min_hours"] == 2.0
    assert daily["resolution_time_stats"]["max_hours"] == 4.0
    assert daily["resolution_time_stats"]["avg_hours"] == 3.0
    assert daily["resolution_time_stats"]["median_hours"] == 3.0
    assert daily["comparison_with_previous_period"]["previous_total_complaints"] == 1
    assert daily["comparison_with_previous_period"]["total_delta"] == 1
    assert daily["comparison_with_previous_period"]["total_percent_change"] == 100.0

    # Even if Gemini flag is toggled on without an API key, report generation succeeds cleanly via python_sql
    with session_factory() as db:
        cfg_no_key = Settings(
            _env_file=None,
            JWT_SECRET_KEY="test-secret-key-at-least-32-characters-long",
            ENABLE_GEMINI_REPORTING=True,
            GEMINI_API_KEY="",
        )
        rep = generate_management_report(db, report_type="daily", target_date=today, settings=cfg_no_key)
        assert rep.generator_mode == "python_sql"
