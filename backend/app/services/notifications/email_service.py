"""Secure, configurable SMTP email notification service with idempotency and background execution."""

from datetime import datetime, timezone
from email.message import EmailMessage
import logging
import smtplib
import ssl
from typing import Callable

from fastapi import BackgroundTasks
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.constants import ApprovalStatus, ComplaintStatus, SeverityLevel, UserRole
from app.models.assignment import Assignment
from app.models.complaint import Complaint
from app.models.complaint_history import ComplaintHistory
from app.models.notification_log import NotificationLog
from app.models.user import User

logger = logging.getLogger("complaint_system.notifications")


class EmailNotificationService:
    """Sends transactional notifications over SMTP without blocking or failing core workflows."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def is_configured(self) -> bool:
        if not self.settings.ENABLE_EMAIL_NOTIFICATIONS:
            return False
        if not (self.settings.SMTP_HOST or "").strip():
            return False
        sender = (self.settings.SMTP_SENDER_EMAIL or self.settings.SMTP_USERNAME or "").strip()
        return bool(sender)

    def send_smtp_message(self, recipient_email: str, subject: str, body_text: str) -> None:
        """Send a single plain-text email via configured SMTP settings. Never logs credentials."""
        host = self.settings.SMTP_HOST.strip()
        port = int(self.settings.SMTP_PORT)
        username = (self.settings.SMTP_USERNAME or "").strip()
        password = self.settings.SMTP_PASSWORD or ""
        sender = (self.settings.SMTP_SENDER_EMAIL or username).strip()
        timeout = int(self.settings.SMTP_TIMEOUT_SECONDS)

        msg = EmailMessage()
        msg["From"] = sender
        msg["To"] = recipient_email
        msg["Subject"] = subject
        msg.set_content(body_text)

        context = ssl.create_default_context()
        if self.settings.SMTP_USE_SSL:
            with smtplib.SMTP_SSL(host=host, port=port, timeout=timeout, context=context) as server:
                if username and password:
                    server.login(username, password)
                server.send_message(msg)
        else:
            with smtplib.SMTP(host=host, port=port, timeout=timeout) as server:
                if self.settings.SMTP_USE_TLS:
                    server.starttls(context=context)
                if username and password:
                    server.login(username, password)
                server.send_message(msg)

    def deliver_queued_notification(
        self,
        session_factory: Callable[[], Session],
        log_id: int,
        recipient_email: str,
        subject: str,
        body_text: str,
    ) -> None:
        """Background task handler that sends SMTP mail and records outcome gracefully."""
        if not self.settings.ENABLE_EMAIL_NOTIFICATIONS:
            return

        status_value = "failed"
        error_msg: str | None = None
        sent_at: datetime | None = None

        if not self.is_configured():
            error_msg = "SMTP host or sender email is not configured."
            logger.warning("Email notification %s skipped: SMTP host/sender not configured.", log_id)
        else:
            try:
                self.send_smtp_message(recipient_email=recipient_email, subject=subject, body_text=body_text)
                status_value = "sent"
                sent_at = datetime.now(timezone.utc)
            except Exception as exc:
                # Never log SMTP credentials or sensitive payloads
                error_msg = f"{type(exc).__name__}: delivery failed"
                logger.warning("Email notification %s to %s failed (%s).", log_id, recipient_email, type(exc).__name__)

        try:
            with session_factory() as db:
                row = db.query(NotificationLog).filter(NotificationLog.id == log_id).first()
                if row is not None:
                    row.status = status_value
                    row.error_message = error_msg
                    row.sent_at = sent_at
                    db.commit()
        except Exception as db_exc:
            logger.warning("Could not update NotificationLog %s (%s).", log_id, type(db_exc).__name__)


def _enqueue_email(
    db: Session,
    background_tasks: BackgroundTasks | None,
    session_factory: Callable[[], Session],
    settings: Settings,
    event_key: str,
    event_type: str,
    complaint_id: int | None,
    recipient_email: str,
    subject: str,
    body_text: str,
) -> bool:
    if not settings.ENABLE_EMAIL_NOTIFICATIONS:
        return False

    clean_recipient = recipient_email.strip().lower()
    if not clean_recipient:
        return False

    # Prevent duplicate notifications for the exact same event_key
    existing = db.query(NotificationLog).filter(NotificationLog.event_key == event_key).first()
    if existing is not None and existing.status in {"queued", "sent"}:
        return False

    if existing is not None:
        log_row = existing
        log_row.status = "queued"
        log_row.error_message = None
    else:
        log_row = NotificationLog(
            event_key=event_key,
            event_type=event_type,
            complaint_id=complaint_id,
            recipient_email=clean_recipient,
            subject=subject[:255],
            status="queued",
        )
        db.add(log_row)
    db.commit()
    db.refresh(log_row)

    service = EmailNotificationService(settings)
    if background_tasks is not None:
        background_tasks.add_task(
            service.deliver_queued_notification,
            session_factory,
            log_row.id,
            clean_recipient,
            subject,
            body_text,
        )
    else:
        service.deliver_queued_notification(session_factory, log_row.id, clean_recipient, subject, body_text)
    return True


def notify_complaint_submitted(
    db: Session,
    background_tasks: BackgroundTasks | None,
    session_factory: Callable[[], Session],
    settings: Settings,
    complaint: Complaint,
    student: User,
) -> bool:
    dept_name = complaint.department.name if complaint.department else "Administrative Office"
    subject = f"[Complaint #{complaint.id}] Submission Confirmed"
    body = (
        f"Hello {student.full_name},\n\n"
        f"Your complaint (#{complaint.id}) has been received.\n"
        f"Category: {complaint.category}\n"
        f"Severity: {complaint.severity.value}\n"
        f"Assigned Department: {dept_name}\n"
        f"Current Status: {complaint.status.value}\n\n"
        f"You can track updates from your student dashboard.\n"
    )
    return _enqueue_email(
        db=db,
        background_tasks=background_tasks,
        session_factory=session_factory,
        settings=settings,
        event_key=f"complaint_submitted:{complaint.id}:{student.email.lower()}",
        event_type="complaint_submitted",
        complaint_id=complaint.id,
        recipient_email=student.email,
        subject=subject,
        body_text=body,
    )


def notify_admins_critical_safety(
    db: Session,
    background_tasks: BackgroundTasks | None,
    session_factory: Callable[[], Session],
    settings: Settings,
    complaint: Complaint,
) -> int:
    if not settings.ENABLE_EMAIL_NOTIFICATIONS or not settings.ENABLE_ADMIN_CRITICAL_ALERTS:
        return 0
    if not complaint.safety_flagged or complaint.severity != SeverityLevel.CRITICAL:
        return 0

    recipients = settings.admin_alert_emails_list()
    if not recipients:
        admins = (
            db.query(User)
            .filter(
                User.role == UserRole.ADMIN,
                User.is_active.is_(True),
                User.approval_status == ApprovalStatus.APPROVED,
            )
            .all()
        )
        recipients = [a.email.lower() for a in admins if a.email]

    dept_name = complaint.department.name if complaint.department else "Administrative Office"
    subject = f"[CRITICAL SAFETY ALERT] Complaint #{complaint.id} ({complaint.category})"
    body = (
        f"A Critical safety-flagged complaint requires urgent human review.\n\n"
        f"Complaint ID: #{complaint.id}\n"
        f"Category: {complaint.category}\n"
        f"Severity: {complaint.severity.value}\n"
        f"Department: {dept_name}\n"
        f"Location: {complaint.location or 'Not specified'}\n"
        f"Status: {complaint.status.value}\n"
    )

    queued = 0
    for email in dict.fromkeys(recipients):
        if _enqueue_email(
            db=db,
            background_tasks=background_tasks,
            session_factory=session_factory,
            settings=settings,
            event_key=f"critical_safety_alert:{complaint.id}:{email}",
            event_type="critical_safety_alert",
            complaint_id=complaint.id,
            recipient_email=email,
            subject=subject,
            body_text=body,
        ):
            queued += 1
    return queued


def notify_staff_assigned(
    db: Session,
    background_tasks: BackgroundTasks | None,
    session_factory: Callable[[], Session],
    settings: Settings,
    complaint: Complaint,
    assignment: Assignment,
    assignee: User | None,
) -> bool:
    recipient_email = assignee.email if assignee is not None else (
        assignment.department.contact_email if assignment.department else None
    )
    if not recipient_email:
        return False

    dept_name = assignment.department.name if assignment.department else "Assigned Department"
    recipient_name = assignee.full_name if assignee is not None else dept_name
    subject = f"[Complaint #{complaint.id}] New Assignment ({complaint.severity.value})"
    body = (
        f"Hello {recipient_name},\n\n"
        f"Complaint #{complaint.id} has been assigned to you ({dept_name}).\n"
        f"Category: {complaint.category}\n"
        f"Severity: {complaint.severity.value}\n"
        f"Status: {complaint.status.value}\n"
        f"Notes: {assignment.notes or 'None'}\n"
    )
    return _enqueue_email(
        db=db,
        background_tasks=background_tasks,
        session_factory=session_factory,
        settings=settings,
        event_key=f"complaint_assigned:{complaint.id}:{assignment.id}:{recipient_email.lower()}",
        event_type="complaint_assigned",
        complaint_id=complaint.id,
        recipient_email=recipient_email,
        subject=subject,
        body_text=body,
    )


def notify_student_status_or_resolution(
    db: Session,
    background_tasks: BackgroundTasks | None,
    session_factory: Callable[[], Session],
    settings: Settings,
    complaint: Complaint,
    history_entry: ComplaintHistory | None,
    new_status: ComplaintStatus,
) -> bool:
    student = complaint.student
    if student is None or not student.email:
        return False

    history_id = history_entry.id if history_entry is not None else "latest"
    if new_status == ComplaintStatus.RESOLVED:
        event_type = "complaint_resolved"
        event_key = f"complaint_resolved:{complaint.id}:{history_id}:{student.email.lower()}"
        subject = f"[Complaint #{complaint.id}] Complaint Resolved"
        body = (
            f"Hello {student.full_name},\n\n"
            f"Your complaint (#{complaint.id}) has been marked as Resolved.\n"
            f"Category: {complaint.category}\n"
            f"Resolution Notes: {complaint.resolution_notes or 'Resolved by department staff.'}\n"
        )
    else:
        event_type = "complaint_status_updated"
        event_key = f"complaint_status_updated:{complaint.id}:{history_id}:{student.email.lower()}"
        subject = f"[Complaint #{complaint.id}] Status Updated to {new_status.value}"
        body = (
            f"Hello {student.full_name},\n\n"
            f"The status of your complaint (#{complaint.id}) has been updated to: {new_status.value}.\n"
            f"Category: {complaint.category}\n"
            f"Severity: {complaint.severity.value}\n"
            f"Notes: {complaint.resolution_notes or 'No additional notes.'}\n"
        )

    return _enqueue_email(
        db=db,
        background_tasks=background_tasks,
        session_factory=session_factory,
        settings=settings,
        event_key=event_key,
        event_type=event_type,
        complaint_id=complaint.id,
        recipient_email=student.email,
        subject=subject,
        body_text=body,
    )
