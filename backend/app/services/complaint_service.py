"""Service layer orchestrating complaint submission, lifecycle transitions, assignments, and history."""

from datetime import datetime, timezone
import json
from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.core.config import Settings
from app.core.constants import ALLOWED_STATUS_TRANSITIONS, ApprovalStatus, ComplaintStatus, SeverityLevel, UserRole
from app.models.assignment import Assignment
from app.models.complaint import Complaint
from app.models.complaint_analysis import ComplaintAnalysis
from app.models.complaint_history import ComplaintHistory
from app.models.department import Department
from app.models.recommendation import Recommendation
from app.models.user import User
from app.services.nlp.classifier import ComplaintClassifierService
from app.services.nlp.preprocessor import normalize_complaint_text
from app.services.nlp.sentiment import get_sentiment_analyzer
from app.services.nlp.severity import assess_severity
from app.services.nlp.similarity import DuplicateDetectorService
from app.services.recommendations.recommender import generate_recommendation
from app.services.routing.router import resolve_department_for_category


def record_history(
    db: Session,
    complaint_id: int,
    actor_user_id: int | None,
    action: str,
    field_name: str | None = None,
    old_value: str | None = None,
    new_value: str | None = None,
    note: str | None = None,
) -> ComplaintHistory:
    entry = ComplaintHistory(
        complaint_id=complaint_id,
        actor_user_id=actor_user_id,
        action=action,
        field_name=field_name,
        old_value=old_value,
        new_value=new_value,
        note=note,
    )
    db.add(entry)
    return entry


def submit_complaint(
    db: Session,
    student: User,
    raw_text: str,
    title: str | None,
    location: str | None,
    classifier_service: ComplaintClassifierService,
    duplicate_service: DuplicateDetectorService,
    settings: Settings,
) -> Complaint:
    cleaned_raw = raw_text.strip()
    normalized = normalize_complaint_text(cleaned_raw)

    # 1. Duplicate check against existing complaints (cached TF-IDF vectors)
    existing_rows = [
        {
            "id": row.id,
            "raw_text": row.raw_text,
            "category": row.category,
            "status": row.status.value if hasattr(row.status, "value") else str(row.status),
        }
        for row in db.query(Complaint.id, Complaint.raw_text, Complaint.category, Complaint.status).all()
    ]
    dup_result = duplicate_service.check_duplicate(
        cleaned_raw,
        existing_records=existing_rows,
        threshold=settings.DUPLICATE_SIMILARITY_THRESHOLD,
    )

    # 2. NLP category classification
    prediction = classifier_service.predict(
        cleaned_raw,
        confidence_threshold=settings.CLASSIFIER_CONFIDENCE_THRESHOLD,
    )

    # 3. Rule-based severity detection (strictly independent of sentiment)
    severity_result = assess_severity(cleaned_raw, category=prediction.predicted_category, db=db)

    # 4. Optional modular sentiment analysis
    sentiment_analyzer = get_sentiment_analyzer(settings.ENABLE_SENTIMENT_ANALYSIS)
    sentiment_result = sentiment_analyzer.analyze(cleaned_raw)

    # 5. Deterministic department routing
    department = resolve_department_for_category(db, prediction.predicted_category)

    needs_human_review = prediction.needs_human_review or severity_result.needs_human_review or dup_result.is_possible_duplicate
    initial_status = ComplaintStatus.UNDER_REVIEW if needs_human_review else (
        ComplaintStatus.ASSIGNED if department is not None else ComplaintStatus.SUBMITTED
    )

    complaint = Complaint(
        student_id=student.id,
        department_id=department.id if department else None,
        title=title.strip() if title else None,
        raw_text=cleaned_raw,
        normalized_text=normalized,
        location=location.strip() if location else None,
        category=prediction.predicted_category,
        severity=severity_result.severity,
        status=initial_status,
        needs_human_review=needs_human_review,
        safety_flagged=severity_result.safety_indicator_triggered,
        possible_duplicate=dup_result.is_possible_duplicate,
    )
    db.add(complaint)
    db.flush()

    analysis = ComplaintAnalysis(
        complaint_id=complaint.id,
        predicted_category=prediction.predicted_category,
        confidence_score=prediction.confidence_score,
        is_low_confidence=prediction.is_low_confidence,
        top_predictions_json=json.dumps(prediction.top_predictions),
        model_name=prediction.model_name,
        model_version=prediction.model_version,
        severity_level=severity_result.severity,
        severity_reason=severity_result.reason,
        matched_rules_json=json.dumps(severity_result.matched_rules),
        safety_indicator_triggered=severity_result.safety_indicator_triggered,
        escalation_threshold_hours=severity_result.escalation_threshold_hours,
        sentiment_enabled=sentiment_result.enabled,
        sentiment_label=sentiment_result.label,
        sentiment_score=sentiment_result.score,
        is_possible_duplicate=dup_result.is_possible_duplicate,
        max_similarity_score=dup_result.max_similarity_score,
        duplicate_matches_json=json.dumps(
            [
                {
                    "complaint_id": m.complaint_id,
                    "category": m.category,
                    "status": m.status,
                    "similarity_score": m.similarity_score,
                    "excerpt": m.excerpt,
                }
                for m in dup_result.matches
            ]
        ),
    )
    db.add(analysis)

    dept_name = department.name if department else "Administrative Office"
    if department is not None:
        db.add(
            Assignment(
                complaint_id=complaint.id,
                department_id=department.id,
                assigned_to_user_id=None,
                assigned_by_user_id=None,
                notes="Initial automated department routing.",
                is_active=True,
            )
        )

    rec_output = generate_recommendation(
        category=prediction.predicted_category,
        severity=severity_result.severity,
        department_name=dept_name,
        is_low_confidence=prediction.is_low_confidence,
        is_possible_duplicate=dup_result.is_possible_duplicate,
        safety_triggered=severity_result.safety_indicator_triggered,
        db=db,
    )
    db.add(
        Recommendation(
            complaint_id=complaint.id,
            category=rec_output.category,
            severity=rec_output.severity,
            department_name=rec_output.department_name,
            rule_code=rec_output.rule_code,
            recommended_actions_json=json.dumps(rec_output.recommended_actions),
            guidance_summary=rec_output.guidance_summary,
        )
    )

    record_history(
        db=db,
        complaint_id=complaint.id,
        actor_user_id=student.id,
        action="complaint_submitted",
        field_name="status",
        old_value=None,
        new_value=initial_status.value,
        note=(
            f"Category={prediction.predicted_category} (conf={prediction.confidence_score:.2f}), "
            f"Severity={severity_result.severity.value}, Routed={dept_name}"
        ),
    )
    if severity_result.safety_indicator_triggered:
        record_history(
            db=db,
            complaint_id=complaint.id,
            actor_user_id=None,
            action="safety_escalation_flagged",
            field_name="safety_flagged",
            old_value="false",
            new_value="true",
            note=severity_result.reason,
        )

    db.commit()

    # Incrementally index the newly created complaint so next requests stay O(1)
    duplicate_service.sync_with_records(
        existing_rows
        + [
            {
                "id": complaint.id,
                "raw_text": complaint.raw_text,
                "category": complaint.category,
                "status": complaint.status.value,
            }
        ]
    )

    return get_complaint_with_relations(db, complaint.id)


def get_complaint_with_relations(db: Session, complaint_id: int) -> Complaint | None:
    return (
        db.query(Complaint)
        .options(
            joinedload(Complaint.student),
            joinedload(Complaint.department),
            joinedload(Complaint.analysis),
            joinedload(Complaint.recommendation),
            joinedload(Complaint.assignments).joinedload(Assignment.department),
            joinedload(Complaint.assignments).joinedload(Assignment.assigned_to),
        )
        .filter(Complaint.id == complaint_id)
        .first()
    )


def ensure_complaint_access(complaint: Complaint, user: User) -> None:
    role = user.role.value if hasattr(user.role, "value") else str(user.role)
    if role == UserRole.ADMIN.value:
        return
    if role == UserRole.STUDENT.value:
        if complaint.student_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Students can only access their own complaints.",
            )
        return
    if role == UserRole.STAFF.value:
        if user.department_id is None or complaint.department_id != user.department_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Department staff can only access complaints assigned to their department.",
            )
        return
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")


def update_complaint_status(
    db: Session,
    complaint: Complaint,
    actor: User,
    new_status: ComplaintStatus,
    resolution_notes: str | None = None,
) -> Complaint:
    ensure_complaint_access(complaint, actor)
    current_status = complaint.status

    if actor.role == UserRole.STUDENT:
        # Students may only reopen their own resolved/rejected complaints
        if new_status != ComplaintStatus.REOPENED or current_status not in {
            ComplaintStatus.RESOLVED,
            ComplaintStatus.REJECTED,
        }:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Students may only reopen resolved or rejected complaints.",
            )
    else:
        if new_status != current_status:
            allowed = ALLOWED_STATUS_TRANSITIONS.get(current_status, set())
            if new_status not in allowed and actor.role != UserRole.ADMIN:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Invalid status transition from '{current_status.value}' to '{new_status.value}'.",
                )

    old_status = current_status.value
    complaint.status = new_status
    if new_status == ComplaintStatus.RESOLVED:
        complaint.resolved_at = datetime.now(timezone.utc)
    elif new_status == ComplaintStatus.REOPENED:
        complaint.resolved_at = None

    if resolution_notes is not None and resolution_notes.strip():
        complaint.resolution_notes = resolution_notes.strip()

    record_history(
        db=db,
        complaint_id=complaint.id,
        actor_user_id=actor.id,
        action="status_updated",
        field_name="status",
        old_value=old_status,
        new_value=new_status.value,
        note=resolution_notes.strip() if resolution_notes else None,
    )
    db.commit()
    return get_complaint_with_relations(db, complaint.id)


def assign_complaint(
    db: Session,
    complaint: Complaint,
    actor: User,
    department_id: int | None = None,
    assigned_to_user_id: int | None = None,
    notes: str | None = None,
) -> Complaint:
    ensure_complaint_access(complaint, actor)
    if actor.role == UserRole.STUDENT:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Students cannot assign complaints.")

    target_dept_id = department_id or complaint.department_id
    if actor.role == UserRole.STAFF and department_id is not None and department_id != actor.department_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff cannot reassign complaints outside their department; ask Admin to reroute.",
        )

    if target_dept_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Target department is required.")

    dept = db.query(Department).filter(Department.id == target_dept_id, Department.is_active.is_(True)).first()
    if dept is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target department not found or inactive.")

    assignee = None
    if assigned_to_user_id is not None:
        assignee = (
            db.query(User)
            .filter(
                User.id == assigned_to_user_id,
                User.is_active.is_(True),
                User.approval_status == ApprovalStatus.APPROVED,
            )
            .first()
        )
        if assignee is None or assignee.role not in {UserRole.STAFF, UserRole.ADMIN}:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Assignee must be an active staff or admin user.")
        if assignee.role == UserRole.STAFF and assignee.department_id != dept.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected staff member does not belong to the target department.",
            )

    old_dept_id = complaint.department_id
    complaint.department_id = dept.id
    if complaint.status in {ComplaintStatus.SUBMITTED, ComplaintStatus.UNDER_REVIEW, ComplaintStatus.REOPENED}:
        complaint.status = ComplaintStatus.ASSIGNED

    # Deactivate previous active assignments
    db.query(Assignment).filter(
        Assignment.complaint_id == complaint.id,
        Assignment.is_active.is_(True),
    ).update({"is_active": False})

    db.add(
        Assignment(
            complaint_id=complaint.id,
            department_id=dept.id,
            assigned_to_user_id=assignee.id if assignee else None,
            assigned_by_user_id=actor.id,
            notes=notes.strip() if notes else None,
            is_active=True,
        )
    )

    record_history(
        db=db,
        complaint_id=complaint.id,
        actor_user_id=actor.id,
        action="complaint_assigned",
        field_name="department_id",
        old_value=str(old_dept_id) if old_dept_id else None,
        new_value=str(dept.id),
        note=(
            f"Assigned to department '{dept.name}'"
            + (f" and staff '{assignee.full_name}'" if assignee else "")
            + (f" | {notes.strip()}" if notes else "")
        ),
    )
    db.commit()
    return get_complaint_with_relations(db, complaint.id)


def add_staff_note(
    db: Session,
    complaint: Complaint,
    actor: User,
    note: str,
    mark_as_resolution_note: bool = False,
) -> Complaint:
    ensure_complaint_access(complaint, actor)
    if actor.role == UserRole.STUDENT:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Students cannot add staff notes.")

    cleaned_note = note.strip()
    if mark_as_resolution_note:
        complaint.resolution_notes = cleaned_note

    record_history(
        db=db,
        complaint_id=complaint.id,
        actor_user_id=actor.id,
        action="resolution_note_added" if mark_as_resolution_note else "staff_note_added",
        field_name="resolution_notes" if mark_as_resolution_note else None,
        old_value=None,
        new_value=cleaned_note if mark_as_resolution_note else None,
        note=cleaned_note,
    )
    db.commit()
    return get_complaint_with_relations(db, complaint.id)


def review_and_override_analysis(
    db: Session,
    complaint: Complaint,
    actor: User,
    corrected_category: str | None = None,
    corrected_severity: SeverityLevel | None = None,
    corrected_department_id: int | None = None,
    review_note: str | None = None,
    clear_human_review_flag: bool = True,
) -> Complaint:
    ensure_complaint_access(complaint, actor)
    if actor.role == UserRole.STUDENT:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Students cannot perform human review.")

    if corrected_category and corrected_category != complaint.category:
        old_cat = complaint.category
        complaint.category = corrected_category
        record_history(
            db=db,
            complaint_id=complaint.id,
            actor_user_id=actor.id,
            action="category_corrected",
            field_name="category",
            old_value=old_cat,
            new_value=corrected_category,
            note=review_note,
        )

    if corrected_severity and corrected_severity != complaint.severity:
        old_sev = complaint.severity.value
        complaint.severity = corrected_severity
        if complaint.analysis:
            complaint.analysis.severity_level = corrected_severity
            complaint.analysis.severity_reason = (
                f"Human-reviewed override from {old_sev} to {corrected_severity.value}."
                + (f" Reason: {review_note.strip()}" if review_note else "")
            )
        record_history(
            db=db,
            complaint_id=complaint.id,
            actor_user_id=actor.id,
            action="severity_corrected",
            field_name="severity",
            old_value=old_sev,
            new_value=corrected_severity.value,
            note=review_note,
        )

    resolved_dept_name = complaint.department.name if complaint.department else "Administrative Office"

    if corrected_department_id is not None and corrected_department_id != complaint.department_id:
        if actor.role != UserRole.ADMIN:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only Admin can reroute a complaint to another department during review.",
            )
        dept = db.query(Department).filter(Department.id == corrected_department_id, Department.is_active.is_(True)).first()
        if dept is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found.")
        old_dept = str(complaint.department_id) if complaint.department_id else None
        complaint.department_id = dept.id
        resolved_dept_name = dept.name

        db.query(Assignment).filter(
            Assignment.complaint_id == complaint.id,
            Assignment.is_active.is_(True),
        ).update({"is_active": False})
        db.add(
            Assignment(
                complaint_id=complaint.id,
                department_id=dept.id,
                assigned_to_user_id=None,
                assigned_by_user_id=actor.id,
                notes=review_note.strip() if review_note else "Rerouted during administrative review.",
                is_active=True,
            )
        )

        record_history(
            db=db,
            complaint_id=complaint.id,
            actor_user_id=actor.id,
            action="department_rerouted",
            field_name="department_id",
            old_value=old_dept,
            new_value=str(dept.id),
            note=review_note,
        )

    if clear_human_review_flag:
        complaint.needs_human_review = False

    if complaint.analysis:
        complaint.analysis.reviewed_by_user_id = actor.id
        complaint.analysis.reviewed_at = datetime.now(timezone.utc)
        if review_note:
            complaint.analysis.review_note = review_note.strip()

    # Regenerate deterministic recommendation if category/severity/department changed
    if complaint.recommendation:
        rec = generate_recommendation(
            category=complaint.category,
            severity=complaint.severity,
            department_name=resolved_dept_name,
            is_low_confidence=complaint.analysis.is_low_confidence if complaint.analysis else False,
            is_possible_duplicate=complaint.possible_duplicate,
            safety_triggered=complaint.safety_flagged,
            db=db,
        )
        complaint.recommendation.category = rec.category
        complaint.recommendation.severity = rec.severity
        complaint.recommendation.department_name = rec.department_name
        complaint.recommendation.rule_code = rec.rule_code
        complaint.recommendation.recommended_actions_json = json.dumps(rec.recommended_actions)
        complaint.recommendation.guidance_summary = rec.guidance_summary

    record_history(
        db=db,
        complaint_id=complaint.id,
        actor_user_id=actor.id,
        action="human_review_completed",
        note=review_note,
    )
    db.commit()
    return get_complaint_with_relations(db, complaint.id)
