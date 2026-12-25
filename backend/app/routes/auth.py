"""Authentication routes: student registration, staff requests, login, and profile lookup."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.constants import ApprovalStatus, UserRole
from app.core.security import create_access_token, get_current_user, hash_password, verify_password
from app.database.session import get_db
from app.models.audit_log import AuditLog
from app.models.department import Department
from app.models.user import User
from app.schemas.auth import (
    LoginRequest,
    StaffRegisterRequest,
    StaffRegistrationResponse,
    StudentRegisterRequest,
    TokenResponse,
    UserSummary,
)
from app.schemas.department import DepartmentPublicResponse

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _validate_allowed_email_domain(email: str, settings: Settings) -> None:
    allowed_domains = settings.allowed_email_domains_list()
    if allowed_domains:
        domain = email.rsplit("@", 1)[-1]
        if domain not in allowed_domains:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Email domain is not permitted for registration.",
            )


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register_student(
    payload: StudentRegisterRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TokenResponse:
    """Public registration endpoint for students only. Never permits Admin or Staff creation."""
    email = payload.email.strip().lower()
    _validate_allowed_email_domain(email, settings)

    existing = db.query(User).filter(User.email == email).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        full_name=payload.full_name.strip(),
        email=email,
        hashed_password=hash_password(payload.password),
        role=UserRole.STUDENT,
        department_id=None,
        requested_department_id=None,
        approval_status=ApprovalStatus.APPROVED,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(subject=user.id, role=user.role, settings=settings)
    return TokenResponse(
        access_token=token,
        expires_in_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        user=UserSummary.model_validate(user),
    )


@router.post("/register/staff", response_model=StaffRegistrationResponse, status_code=status.HTTP_201_CREATED)
def register_staff_request(
    payload: StaffRegisterRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> StaffRegistrationResponse:
    """Submit a staff registration request. Remains pending and inactive until Admin approval."""
    email = payload.email.strip().lower()
    _validate_allowed_email_domain(email, settings)

    existing = db.query(User).filter(User.email == email).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account or registration request with this email already exists.",
        )

    if payload.requested_department_id is not None:
        dept = (
            db.query(Department)
            .filter(Department.id == payload.requested_department_id, Department.is_active.is_(True))
            .first()
        )
        if dept is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Requested department not found or inactive.",
            )

    user = User(
        full_name=payload.full_name.strip(),
        email=email,
        hashed_password=hash_password(payload.password),
        role=UserRole.STAFF,
        department_id=None,
        requested_department_id=payload.requested_department_id,
        approval_status=ApprovalStatus.PENDING,
        approval_note=payload.request_note.strip() if payload.request_note else None,
        is_active=False,
    )
    db.add(user)
    db.flush()

    db.add(
        AuditLog(
            actor_user_id=None,
            target_user_id=user.id,
            department_id=payload.requested_department_id,
            action="staff_registration_requested",
            old_value=None,
            new_value=ApprovalStatus.PENDING.value,
            note=payload.request_note.strip() if payload.request_note else None,
        )
    )
    db.commit()
    db.refresh(user)

    return StaffRegistrationResponse(
        message="Staff registration request submitted and is pending admin approval.",
        user=UserSummary.model_validate(user),
    )


@router.post("/login", response_model=TokenResponse)
def login(
    payload: LoginRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TokenResponse:
    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()
    if user is None or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if user.approval_status == ApprovalStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your staff registration request is pending admin approval.",
        )
    if user.approval_status == ApprovalStatus.REJECTED:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your staff registration request was rejected by an administrator.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is disabled.",
        )

    token = create_access_token(subject=user.id, role=user.role, settings=settings)
    return TokenResponse(
        access_token=token,
        expires_in_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        user=UserSummary.model_validate(user),
    )


@router.get("/me", response_model=UserSummary)
def get_me(current_user: User = Depends(get_current_user)) -> UserSummary:
    return UserSummary.model_validate(current_user)


@router.get("/departments", response_model=list[DepartmentPublicResponse])
def list_public_active_departments(db: Session = Depends(get_db)) -> list[DepartmentPublicResponse]:
    """Read-only list of active provisional departments for registration/selection forms."""
    rows = db.query(Department).filter(Department.is_active.is_(True)).order_by(Department.name.asc()).all()
    return [DepartmentPublicResponse.model_validate(d) for d in rows]
