"""Admin routes: complaints, analytics, reports, departments, users, staff approvals, rules, NLP."""

from datetime import date, datetime, timezone
import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session, joinedload

from app.core.config import Settings, get_settings
from app.core.constants import ApprovalStatus, ComplaintStatus, SeverityLevel, UserRole
from app.core.security import hash_password, require_roles
from app.database.session import get_db
from app.models.assignment import Assignment
from app.models.audit_log import AuditLog
from app.models.complaint import Complaint
from app.models.department import Department
from app.models.management_report import ManagementReport
from app.models.system_rule import SystemRule
from app.models.user import User
from app.schemas.auth import (
    AdminCreateUserRequest,
    AdminUpdateUserRoleRequest,
    AuditLogResponse,
    StaffApproveRequest,
    StaffRejectRequest,
    UserSummary,
)
from app.schemas.complaint import ComplaintResponse
from app.schemas.department import DepartmentCreateRequest, DepartmentResponse, DepartmentUpdateRequest
from app.schemas.report import (
    ManagementReportResponse,
    ReportGenerateRequest,
    SystemRuleResponse,
    SystemRuleUpdateRequest,
)
from app.services.analytics.analytics_service import get_daily_analytics, get_monthly_analytics
from app.services.reporting.report_service import generate_management_report

router = APIRouter(
    prefix="/admin",
    tags=["Admin"],
    dependencies=[Depends(require_roles(UserRole.ADMIN))],
)


@router.get("/complaints", response_model=list[ComplaintResponse])
def admin_list_complaints(
    status_filter: ComplaintStatus | None = Query(default=None, alias="status"),
    severity: SeverityLevel | None = Query(default=None),
    category: str | None = Query(default=None),
    department_id: int | None = Query(default=None),
    needs_human_review: bool | None = Query(default=None),
    safety_flagged: bool | None = Query(default=None),
    possible_duplicate: bool | None = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> list[ComplaintResponse]:
    query = db.query(Complaint).options(
        joinedload(Complaint.student),
        joinedload(Complaint.department),
        joinedload(Complaint.analysis),
        joinedload(Complaint.recommendation),
        joinedload(Complaint.assignments).joinedload(Assignment.department),
        joinedload(Complaint.assignments).joinedload(Assignment.assigned_to),
    )

    if status_filter is not None:
        query = query.filter(Complaint.status == status_filter)
    if severity is not None:
        query = query.filter(Complaint.severity == severity)
    if category is not None:
        query = query.filter(Complaint.category == category)
    if department_id is not None:
        query = query.filter(Complaint.department_id == department_id)
    if needs_human_review is not None:
        query = query.filter(Complaint.needs_human_review.is_(needs_human_review))
    if safety_flagged is not None:
        query = query.filter(Complaint.safety_flagged.is_(safety_flagged))
    if possible_duplicate is not None:
        query = query.filter(Complaint.possible_duplicate.is_(possible_duplicate))

    rows = query.order_by(Complaint.created_at.desc(), Complaint.id.desc()).offset(skip).limit(limit).all()
    return [ComplaintResponse.from_orm_model(c) for c in rows]


@router.get("/analytics/daily")
def admin_daily_analytics(
    target_date: date | None = Query(default=None),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return get_daily_analytics(db, target_date=target_date)


@router.get("/analytics/monthly")
def admin_monthly_analytics(
    year: int | None = Query(default=None, ge=2000, le=2100),
    month: int | None = Query(default=None, ge=1, le=12),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return get_monthly_analytics(db, year=year, month=month)


@router.get("/reports", response_model=list[ManagementReportResponse])
def list_management_reports(
    report_type: str | None = Query(default=None),
    limit: int = Query(default=30, ge=1, le=100),
    db: Session = Depends(get_db),
) -> list[ManagementReportResponse]:
    query = db.query(ManagementReport)
    if report_type:
        query = query.filter(ManagementReport.report_type == report_type.lower().strip())
    rows = query.order_by(ManagementReport.created_at.desc(), ManagementReport.id.desc()).limit(limit).all()
    return [ManagementReportResponse.from_orm_model(r) for r in rows]


@router.post("/reports/generate", response_model=ManagementReportResponse, status_code=status.HTTP_201_CREATED)
def generate_report(
    payload: ReportGenerateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    settings: Settings = Depends(get_settings),
) -> ManagementReportResponse:
    report = generate_management_report(
        db=db,
        report_type=payload.report_type,
        target_date=payload.target_date,
        year=payload.year,
        month=payload.month,
        generated_by_user_id=current_user.id,
        settings=settings,
    )
    return ManagementReportResponse.from_orm_model(report)


@router.get("/departments", response_model=list[DepartmentResponse])
def list_departments(db: Session = Depends(get_db)) -> list[DepartmentResponse]:
    rows = db.query(Department).order_by(Department.name.asc()).all()
    return [DepartmentResponse.model_validate(d) for d in rows]


@router.post("/departments", response_model=DepartmentResponse, status_code=status.HTTP_201_CREATED)
def create_department(
    payload: DepartmentCreateRequest,
    db: Session = Depends(get_db),
) -> DepartmentResponse:
    name = payload.name.strip()
    code = payload.code.strip().upper()
    if db.query(Department).filter((Department.name == name) | (Department.code == code)).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Department with this name or code already exists.",
        )
    if payload.category_key:
        if db.query(Department).filter(Department.category_key == payload.category_key.strip()).first():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another department is already mapped to this category_key.",
            )

    dept = Department(
        name=name,
        code=code,
        category_key=payload.category_key.strip() if payload.category_key else None,
        description=payload.description.strip() if payload.description else None,
        contact_email=str(payload.contact_email) if payload.contact_email else None,
        escalation_hours=payload.escalation_hours,
        is_active=True,
    )
    db.add(dept)
    db.commit()
    db.refresh(dept)
    return DepartmentResponse.model_validate(dept)


@router.patch("/departments/{department_id}", response_model=DepartmentResponse)
def update_department(
    department_id: int,
    payload: DepartmentUpdateRequest,
    db: Session = Depends(get_db),
) -> DepartmentResponse:
    dept = db.query(Department).filter(Department.id == department_id).first()
    if dept is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found.")

    if payload.name is not None:
        new_name = payload.name.strip()
        conflict = db.query(Department).filter(Department.name == new_name, Department.id != department_id).first()
        if conflict:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Department with this name already exists.")
        dept.name = new_name
    if payload.category_key is not None:
        new_cat_key = payload.category_key.strip() or None
        if new_cat_key:
            conflict = (
                db.query(Department)
                .filter(Department.category_key == new_cat_key, Department.id != department_id)
                .first()
            )
            if conflict:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Another department is already mapped to this category_key.",
                )
        dept.category_key = new_cat_key
    if payload.description is not None:
        dept.description = payload.description.strip() or None
    if payload.contact_email is not None:
        dept.contact_email = str(payload.contact_email)
    if payload.escalation_hours is not None:
        dept.escalation_hours = payload.escalation_hours
    if payload.is_active is not None:
        dept.is_active = payload.is_active

    db.commit()
    db.refresh(dept)
    return DepartmentResponse.model_validate(dept)


@router.get("/staff-requests", response_model=list[UserSummary])
def list_staff_requests(
    approval_status: ApprovalStatus | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[UserSummary]:
    query = db.query(User).filter(User.role == UserRole.STAFF)
    if approval_status is not None:
        query = query.filter(User.approval_status == approval_status)
    rows = query.order_by(User.created_at.desc(), User.id.desc()).all()
    return [UserSummary.model_validate(u) for u in rows]


@router.post("/staff-requests/{user_id}/approve", response_model=UserSummary)
def approve_staff_request(
    user_id: int,
    payload: StaffApproveRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
) -> UserSummary:
    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Staff request not found.")
    if user.role != UserRole.STAFF:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Target user is not a staff account.")
    if user.approval_status != ApprovalStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Staff request is already '{user.approval_status.value}'.",
        )

    dept = db.query(Department).filter(Department.id == payload.department_id, Department.is_active.is_(True)).first()
    if dept is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assigned department not found or inactive.",
        )

    old_status = user.approval_status.value
    user.approval_status = ApprovalStatus.APPROVED
    user.is_active = True
    user.department_id = dept.id
    user.approved_by_user_id = current_user.id
    user.approved_at = datetime.now(timezone.utc)
    if payload.note is not None:
        user.approval_note = payload.note.strip()

    db.add(
        AuditLog(
            actor_user_id=current_user.id,
            target_user_id=user.id,
            department_id=dept.id,
            action="staff_request_approved",
            old_value=old_status,
            new_value=ApprovalStatus.APPROVED.value,
            note=f"Assigned department '{dept.name}'" + (f" | {payload.note.strip()}" if payload.note else ""),
        )
    )
    db.commit()
    db.refresh(user)
    return UserSummary.model_validate(user)


@router.post("/staff-requests/{user_id}/reject", response_model=UserSummary)
def reject_staff_request(
    user_id: int,
    payload: StaffRejectRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
) -> UserSummary:
    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Staff request not found.")
    if user.role != UserRole.STAFF:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Target user is not a staff account.")
    if user.approval_status != ApprovalStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Staff request is already '{user.approval_status.value}'.",
        )

    old_status = user.approval_status.value
    user.approval_status = ApprovalStatus.REJECTED
    user.is_active = False
    user.department_id = None
    user.approved_by_user_id = current_user.id
    user.approved_at = datetime.now(timezone.utc)
    if payload.note is not None:
        user.approval_note = payload.note.strip()

    db.add(
        AuditLog(
            actor_user_id=current_user.id,
            target_user_id=user.id,
            department_id=None,
            action="staff_request_rejected",
            old_value=old_status,
            new_value=ApprovalStatus.REJECTED.value,
            note=payload.note.strip() if payload.note else "Rejected by administrator.",
        )
    )
    db.commit()
    db.refresh(user)
    return UserSummary.model_validate(user)


@router.get("/audit-logs", response_model=list[AuditLogResponse])
def list_audit_logs(
    action: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> list[AuditLogResponse]:
    query = db.query(AuditLog)
    if action:
        query = query.filter(AuditLog.action == action.strip())
    rows = query.order_by(AuditLog.created_at.desc(), AuditLog.id.desc()).limit(limit).all()
    return [AuditLogResponse.model_validate(entry) for entry in rows]


@router.get("/users", response_model=list[UserSummary])
def list_users(
    role: UserRole | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[UserSummary]:
    query = db.query(User)
    if role is not None:
        query = query.filter(User.role == role)
    rows = query.order_by(User.id.asc()).all()
    return [UserSummary.model_validate(u) for u in rows]


@router.post("/users", response_model=UserSummary, status_code=status.HTTP_201_CREATED)
def admin_create_user(
    payload: AdminCreateUserRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
) -> UserSummary:
    email = payload.email.strip().lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="User with this email already exists.")

    if payload.role == UserRole.STAFF:
        if payload.department_id is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="department_id is required when creating a staff user.",
            )
        dept = db.query(Department).filter(Department.id == payload.department_id, Department.is_active.is_(True)).first()
        if dept is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found or inactive.")

    user = User(
        full_name=payload.full_name.strip(),
        email=email,
        hashed_password=hash_password(payload.password),
        role=payload.role,
        department_id=payload.department_id if payload.role == UserRole.STAFF else None,
        approval_status=ApprovalStatus.APPROVED,
        approved_by_user_id=current_user.id,
        approved_at=datetime.now(timezone.utc),
        is_active=True,
    )
    db.add(user)
    db.flush()
    db.add(
        AuditLog(
            actor_user_id=current_user.id,
            target_user_id=user.id,
            department_id=user.department_id,
            action="admin_user_created",
            old_value=None,
            new_value=payload.role.value,
        )
    )
    db.commit()
    db.refresh(user)
    return UserSummary.model_validate(user)


@router.patch("/users/{user_id}/role", response_model=UserSummary)
def update_user_role(
    user_id: int,
    payload: AdminUpdateUserRoleRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
) -> UserSummary:
    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if user.approval_status != ApprovalStatus.APPROVED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pending or rejected staff requests must be processed via /admin/staff-requests.",
        )

    old_role = user.role.value
    if payload.role == UserRole.STAFF:
        target_dept_id = payload.department_id if payload.department_id is not None else user.department_id
        if target_dept_id is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="department_id is required for staff role.",
            )
        dept = db.query(Department).filter(Department.id == target_dept_id, Department.is_active.is_(True)).first()
        if dept is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found or inactive.")
        user.department_id = dept.id
    else:
        user.department_id = None

    user.role = payload.role
    if payload.is_active is not None:
        user.is_active = payload.is_active

    db.add(
        AuditLog(
            actor_user_id=current_user.id,
            target_user_id=user.id,
            department_id=user.department_id,
            action="user_role_updated",
            old_value=old_role,
            new_value=payload.role.value,
        )
    )
    db.commit()
    db.refresh(user)
    return UserSummary.model_validate(user)


@router.get("/rules", response_model=list[SystemRuleResponse])
def list_system_rules(db: Session = Depends(get_db)) -> list[SystemRuleResponse]:
    rows = db.query(SystemRule).order_by(SystemRule.rule_key.asc()).all()
    return [SystemRuleResponse.from_orm_model(r) for r in rows]


@router.put("/rules/{rule_key}", response_model=SystemRuleResponse)
def update_system_rule(
    rule_key: str,
    payload: SystemRuleUpdateRequest,
    db: Session = Depends(get_db),
) -> SystemRuleResponse:
    rule = db.query(SystemRule).filter(SystemRule.rule_key == rule_key).first()
    if rule is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rule not found.")
    if payload.description is not None:
        rule.description = payload.description.strip()
    rule.payload_json = json.dumps(payload.payload)
    db.commit()
    db.refresh(rule)
    return SystemRuleResponse.from_orm_model(rule)


@router.get("/nlp/evaluation")
def get_nlp_evaluation(request: Request) -> dict[str, Any]:
    report = request.app.state.classifier_service.get_evaluation_report()
    if report is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evaluation report not generated yet.")
    return report
