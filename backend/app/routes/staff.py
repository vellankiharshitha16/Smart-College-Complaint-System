"""Department staff complaint triage, assignment, status, notes, and review routes."""

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session, joinedload

from app.core.config import Settings, get_settings
from app.core.constants import ComplaintStatus, SeverityLevel, UserRole
from app.core.security import get_current_user, require_roles
from app.database.session import get_db
from app.models.assignment import Assignment
from app.models.complaint import Complaint
from app.models.complaint_history import ComplaintHistory
from app.models.user import User
from app.schemas.complaint import (
    AssignmentUpdateRequest,
    ComplaintResponse,
    HumanReviewRequest,
    StaffNoteCreateRequest,
    StatusUpdateRequest,
)
from app.services.complaint_service import (
    add_staff_note,
    assign_complaint,
    get_complaint_with_relations,
    review_and_override_analysis,
    update_complaint_status,
)
from app.services.notifications.email_service import (
    notify_staff_assigned,
    notify_student_status_or_resolution,
)

router = APIRouter(tags=["Staff & Complaint Workflow"])


@router.get("/staff/complaints", response_model=list[ComplaintResponse])
def list_department_complaints(
    status_filter: ComplaintStatus | None = Query(default=None, alias="status"),
    severity: SeverityLevel | None = Query(default=None),
    needs_human_review: bool | None = Query(default=None),
    safety_flagged: bool | None = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF, UserRole.ADMIN)),
) -> list[ComplaintResponse]:
    query = db.query(Complaint).options(
        joinedload(Complaint.student),
        joinedload(Complaint.department),
        joinedload(Complaint.analysis),
        joinedload(Complaint.recommendation),
        joinedload(Complaint.assignments).joinedload(Assignment.department),
        joinedload(Complaint.assignments).joinedload(Assignment.assigned_to),
    )

    if current_user.role == UserRole.STAFF:
        if current_user.department_id is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Staff account is not assigned to a department.",
            )
        query = query.filter(Complaint.department_id == current_user.department_id)

    if status_filter is not None:
        query = query.filter(Complaint.status == status_filter)
    if severity is not None:
        query = query.filter(Complaint.severity == severity)
    if needs_human_review is not None:
        query = query.filter(Complaint.needs_human_review.is_(needs_human_review))
    if safety_flagged is not None:
        query = query.filter(Complaint.safety_flagged.is_(safety_flagged))

    rows = query.order_by(Complaint.created_at.desc(), Complaint.id.desc()).offset(skip).limit(limit).all()
    return [ComplaintResponse.from_orm_model(c) for c in rows]


@router.patch("/complaints/{complaint_id}/status", response_model=ComplaintResponse)
def change_complaint_status(
    complaint_id: int,
    payload: StatusUpdateRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> ComplaintResponse:
    complaint = get_complaint_with_relations(db, complaint_id)
    if complaint is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found.")

    previous_status = complaint.status
    updated = update_complaint_status(
        db=db,
        complaint=complaint,
        actor=current_user,
        new_status=payload.status,
        resolution_notes=payload.resolution_notes,
    )

    if payload.status != previous_status:
        latest_history = (
            db.query(ComplaintHistory)
            .filter(
                ComplaintHistory.complaint_id == updated.id,
                ComplaintHistory.action == "status_updated",
            )
            .order_by(ComplaintHistory.id.desc())
            .first()
        )
        notify_student_status_or_resolution(
            db=db,
            background_tasks=background_tasks,
            session_factory=request.app.state.session_factory,
            settings=settings,
            complaint=updated,
            history_entry=latest_history,
            new_status=payload.status,
        )
    return ComplaintResponse.from_orm_model(updated)


@router.patch("/complaints/{complaint_id}/assignment", response_model=ComplaintResponse)
def update_complaint_assignment(
    complaint_id: int,
    payload: AssignmentUpdateRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF, UserRole.ADMIN)),
    settings: Settings = Depends(get_settings),
) -> ComplaintResponse:
    complaint = get_complaint_with_relations(db, complaint_id)
    if complaint is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found.")
    updated = assign_complaint(
        db=db,
        complaint=complaint,
        actor=current_user,
        department_id=payload.department_id,
        assigned_to_user_id=payload.assigned_to_user_id,
        notes=payload.notes,
    )
    active_assignment = next((a for a in updated.assignments if a.is_active), None)
    if active_assignment is not None:
        notify_staff_assigned(
            db=db,
            background_tasks=background_tasks,
            session_factory=request.app.state.session_factory,
            settings=settings,
            complaint=updated,
            assignment=active_assignment,
            assignee=active_assignment.assigned_to,
        )
    return ComplaintResponse.from_orm_model(updated)


@router.post("/complaints/{complaint_id}/notes", response_model=ComplaintResponse)
def create_staff_note(
    complaint_id: int,
    payload: StaffNoteCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF, UserRole.ADMIN)),
) -> ComplaintResponse:
    complaint = get_complaint_with_relations(db, complaint_id)
    if complaint is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found.")
    updated = add_staff_note(
        db=db,
        complaint=complaint,
        actor=current_user,
        note=payload.note,
        mark_as_resolution_note=payload.mark_as_resolution_note,
    )
    return ComplaintResponse.from_orm_model(updated)


@router.patch("/complaints/{complaint_id}/review", response_model=ComplaintResponse)
def review_complaint_analysis(
    complaint_id: int,
    payload: HumanReviewRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF, UserRole.ADMIN)),
) -> ComplaintResponse:
    complaint = get_complaint_with_relations(db, complaint_id)
    if complaint is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found.")
    updated = review_and_override_analysis(
        db=db,
        complaint=complaint,
        actor=current_user,
        corrected_category=payload.corrected_category,
        corrected_severity=payload.corrected_severity,
        corrected_department_id=payload.corrected_department_id,
        review_note=payload.review_note,
        clear_human_review_flag=payload.clear_human_review_flag,
    )
    return ComplaintResponse.from_orm_model(updated)
