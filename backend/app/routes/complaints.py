"""Complaint submission and ownership-protected lookup routes."""

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session, joinedload

from app.core.config import Settings, get_settings
from app.core.constants import ComplaintStatus
from app.core.security import get_current_user
from app.database.session import get_db
from app.models.assignment import Assignment
from app.models.complaint import Complaint
from app.models.complaint_history import ComplaintHistory
from app.models.user import User
from app.schemas.complaint import ComplaintCreateRequest, ComplaintHistoryResponse, ComplaintResponse
from app.services.complaint_service import (
    ensure_complaint_access,
    get_complaint_with_relations,
    submit_complaint,
)
from app.services.notifications.email_service import (
    notify_admins_critical_safety,
    notify_complaint_submitted,
)

router = APIRouter(prefix="/complaints", tags=["Complaints"])


@router.post("", response_model=ComplaintResponse, status_code=status.HTTP_201_CREATED)
def create_complaint(
    payload: ComplaintCreateRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> ComplaintResponse:
    classifier_service = request.app.state.classifier_service
    duplicate_service = request.app.state.duplicate_service
    session_factory = request.app.state.session_factory

    complaint = submit_complaint(
        db=db,
        student=current_user,
        raw_text=payload.complaint_text,
        title=payload.title,
        location=payload.location,
        classifier_service=classifier_service,
        duplicate_service=duplicate_service,
        settings=settings,
    )

    notify_complaint_submitted(
        db=db,
        background_tasks=background_tasks,
        session_factory=session_factory,
        settings=settings,
        complaint=complaint,
        student=current_user,
    )
    notify_admins_critical_safety(
        db=db,
        background_tasks=background_tasks,
        session_factory=session_factory,
        settings=settings,
        complaint=complaint,
    )
    return ComplaintResponse.from_orm_model(complaint)


@router.get("/my", response_model=list[ComplaintResponse])
def list_my_complaints(
    status_filter: ComplaintStatus | None = Query(default=None, alias="status"),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[ComplaintResponse]:
    query = (
        db.query(Complaint)
        .options(
            joinedload(Complaint.student),
            joinedload(Complaint.department),
            joinedload(Complaint.analysis),
            joinedload(Complaint.recommendation),
            joinedload(Complaint.assignments).joinedload(Assignment.department),
            joinedload(Complaint.assignments).joinedload(Assignment.assigned_to),
        )
        .filter(Complaint.student_id == current_user.id)
    )
    if status_filter is not None:
        query = query.filter(Complaint.status == status_filter)

    rows = query.order_by(Complaint.created_at.desc(), Complaint.id.desc()).offset(skip).limit(limit).all()
    return [ComplaintResponse.from_orm_model(c) for c in rows]


@router.get("/{complaint_id}", response_model=ComplaintResponse)
def get_complaint_detail(
    complaint_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ComplaintResponse:
    complaint = get_complaint_with_relations(db, complaint_id)
    if complaint is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found.")
    ensure_complaint_access(complaint, current_user)
    return ComplaintResponse.from_orm_model(complaint)


@router.get("/{complaint_id}/history", response_model=list[ComplaintHistoryResponse])
def get_complaint_history(
    complaint_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[ComplaintHistoryResponse]:
    complaint = db.query(Complaint).filter(Complaint.id == complaint_id).first()
    if complaint is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found.")
    ensure_complaint_access(complaint, current_user)

    entries = (
        db.query(ComplaintHistory)
        .filter(ComplaintHistory.complaint_id == complaint_id)
        .order_by(ComplaintHistory.created_at.asc(), ComplaintHistory.id.asc())
        .all()
    )
    return [ComplaintHistoryResponse.model_validate(item) for item in entries]
