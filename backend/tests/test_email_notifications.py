"""Tests for SMTP email notifications (mocked), failure resilience, deduplication, and disabled mode."""

import smtplib
from pathlib import Path
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.core.config import Settings
from app.core.constants import ApprovalStatus, UserRole
from app.core.security import hash_password
from app.database.session import build_engine, get_db
from app.main import create_app
from app.models.notification_log import NotificationLog
from app.models.user import User
from app.services.notifications.email_service import EmailNotificationService
from tests.conftest import PROJECT_ROOT, login_headers


def _build_email_enabled_context(tmp_path: Path):
    test_db_path = tmp_path / "email_test.db"
    model_dir = tmp_path / "model_artifacts"
    settings = Settings(
        _env_file=None,
        APP_ENV="test",
        JWT_SECRET_KEY="test-only-ephemeral-secret-key-at-least-32-chars",
        DATABASE_URL=f"sqlite:///{test_db_path.as_posix()}",
        DATASET_PATH=str(PROJECT_ROOT / "combined_college_complaints_dataset.csv"),
        NLP_MODEL_DIR=str(model_dir),
        ENABLE_SCHEDULER=False,
        ENABLE_GEMINI_REPORTING=False,
        ENABLE_SENTIMENT_ANALYSIS=False,
        ENABLE_EMAIL_NOTIFICATIONS=True,
        ENABLE_ADMIN_CRITICAL_ALERTS=True,
        SMTP_HOST="smtp.mock.local",
        SMTP_PORT=587,
        SMTP_USERNAME="noreply@mock.edu",
        SMTP_PASSWORD="mock-password-never-logged",
        SMTP_SENDER_EMAIL="noreply@mock.edu",
        SMTP_USE_TLS=True,
    )
    test_engine = build_engine(settings.DATABASE_URL)
    TestSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine, future=True)
    app = create_app(settings_override=settings, db_engine=test_engine, session_factory=TestSessionLocal)

    def override_get_db():
        db = TestSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    return app, TestSessionLocal, test_engine


def test_email_notifications_all_events_mocked_and_deduplicated(tmp_path: Path, monkeypatch):
    sent_messages: list[tuple[str, str, str]] = []

    def fake_send(self, recipient_email: str, subject: str, body_text: str) -> None:
        sent_messages.append((recipient_email, subject, body_text))

    monkeypatch.setattr(EmailNotificationService, "send_smtp_message", fake_send)

    app, TestSessionLocal, test_engine = _build_email_enabled_context(tmp_path)
    try:
        with TestClient(app) as client:
            with TestSessionLocal() as db:
                db.add(
                    User(
                        full_name="Alert Admin",
                        email="admin@mock.edu",
                        hashed_password=hash_password("AdminPass123!"),
                        role=UserRole.ADMIN,
                        approval_status=ApprovalStatus.APPROVED,
                        is_active=True,
                    )
                )
                db.commit()

            admin_headers = login_headers(client, "admin@mock.edu", "AdminPass123!")
            client.post(
                "/api/auth/register",
                json={"full_name": "Student Mail", "email": "student@mock.edu", "password": "Password123!"},
            )
            student_headers = login_headers(client, "student@mock.edu", "Password123!")

            depts = client.get("/api/admin/departments", headers=admin_headers).json()
            elec_dept = next(d for d in depts if d["category_key"] == "Electrical")

            staff_resp = client.post(
                "/api/admin/users",
                headers=admin_headers,
                json={
                    "full_name": "Elec Staff",
                    "email": "elecstaff@mock.edu",
                    "password": "Password123!",
                    "role": "staff",
                    "department_id": elec_dept["id"],
                },
            )
            staff_id = staff_resp.json()["id"]
            staff_headers = login_headers(client, "elecstaff@mock.edu", "Password123!")

            # 1 & 2. Submission confirmation to student + Critical safety alert to Admin
            sub = client.post(
                "/api/complaints",
                headers=student_headers,
                json={"complaint_text": "Exposed live wire with sparks in electrical panel"},
            )
            assert sub.status_code == 201
            cid = sub.json()["id"]

            assert any(r == "student@mock.edu" and "Submission Confirmed" in s for r, s, _ in sent_messages)
            assert any(r == "admin@mock.edu" and "CRITICAL SAFETY ALERT" in s for r, s, _ in sent_messages)

            # 3. Staff assignment notification
            sent_messages.clear()
            assign = client.patch(
                f"/api/complaints/{cid}/assignment",
                headers=staff_headers,
                json={"assigned_to_user_id": staff_id, "notes": "Inspecting panel now."},
            )
            assert assign.status_code == 200
            assert len(sent_messages) == 1
            assert sent_messages[0][0] == "elecstaff@mock.edu"
            assert "New Assignment" in sent_messages[0][1]

            # 4. Status update notification (non-resolved)
            sent_messages.clear()
            prog = client.patch(
                f"/api/complaints/{cid}/status",
                headers=staff_headers,
                json={"status": "In Progress"},
            )
            assert prog.status_code == 200
            assert len(sent_messages) == 1
            assert sent_messages[0][0] == "student@mock.edu"
            assert "Status Updated to In Progress" in sent_messages[0][1]

            # Repeating identical status produces zero duplicate emails
            sent_messages.clear()
            prog_repeat = client.patch(
                f"/api/complaints/{cid}/status",
                headers=staff_headers,
                json={"status": "In Progress"},
            )
            assert prog_repeat.status_code == 200
            assert len(sent_messages) == 0

            # 5. Resolution notification (sends single resolution email, not duplicate status+resolved)
            sent_messages.clear()
            res = client.patch(
                f"/api/complaints/{cid}/status",
                headers=staff_headers,
                json={"status": "Resolved", "resolution_notes": "Replaced damaged wiring."},
            )
            assert res.status_code == 200
            assert len(sent_messages) == 1
            assert sent_messages[0][0] == "student@mock.edu"
            assert "Complaint Resolved" in sent_messages[0][1]

            with TestSessionLocal() as db:
                logs = db.query(NotificationLog).all()
                assert all(log.status == "sent" for log in logs)
                assert len({log.event_key for log in logs}) == len(logs)
    finally:
        test_engine.dispose()


def test_smtp_failure_does_not_break_complaint_workflow(tmp_path: Path, monkeypatch):
    def broken_send(self, recipient_email: str, subject: str, body_text: str) -> None:
        raise smtplib.SMTPException("Simulated SMTP failure with secret=do_not_leak")

    monkeypatch.setattr(EmailNotificationService, "send_smtp_message", broken_send)

    app, TestSessionLocal, test_engine = _build_email_enabled_context(tmp_path)
    try:
        with TestClient(app) as client:
            client.post(
                "/api/auth/register",
                json={"full_name": "Resilient Student", "email": "resilient@mock.edu", "password": "Password123!"},
            )
            headers = login_headers(client, "resilient@mock.edu", "Password123!")

            resp = client.post(
                "/api/complaints",
                headers=headers,
                json={"complaint_text": "Hostel WiFi is down on third floor"},
            )
            assert resp.status_code == 201

            with TestSessionLocal() as db:
                logs = db.query(NotificationLog).all()
                assert len(logs) == 1
                assert logs[0].status == "failed"
                assert "do_not_leak" not in (logs[0].error_message or "")
    finally:
        test_engine.dispose()


def test_email_disabled_mode_never_calls_smtp(test_context, monkeypatch):
    called = False

    def should_not_be_called(self, recipient_email: str, subject: str, body_text: str) -> None:
        nonlocal called
        called = True

    monkeypatch.setattr(EmailNotificationService, "send_smtp_message", should_not_be_called)

    client = test_context["client"]
    client.post(
        "/api/auth/register",
        json={"full_name": "NoMail Student", "email": "nomail@student.edu", "password": "Password123!"},
    )
    headers = login_headers(client, "nomail@student.edu", "Password123!")
    resp = client.post(
        "/api/complaints",
        headers=headers,
        json={"complaint_text": "Library air conditioning is not cooling"},
    )
    assert resp.status_code == 201
    assert called is False
