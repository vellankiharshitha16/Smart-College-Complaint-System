"""Authentication, staff approval, audit log, and user schemas."""

from datetime import datetime
from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.core.constants import ApprovalStatus, UserRole


class StudentRegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class StaffRegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    requested_department_id: int | None = None
    request_note: str | None = Field(default=None, max_length=500)


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: EmailStr
    role: UserRole
    department_id: int | None = None
    requested_department_id: int | None = None
    approval_status: ApprovalStatus
    approval_note: str | None = None
    approved_by_user_id: int | None = None
    approved_at: datetime | None = None
    is_active: bool
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in_minutes: int
    user: UserSummary


class StaffRegistrationResponse(BaseModel):
    message: str
    user: UserSummary


class StaffApproveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    department_id: int
    note: str | None = Field(default=None, max_length=500)


class StaffRejectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    note: str | None = Field(default=None, max_length=500)


class AdminCreateUserRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: UserRole
    department_id: int | None = None


class AdminUpdateUserRoleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: UserRole
    department_id: int | None = None
    is_active: bool | None = None


class AuditLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    actor_user_id: int | None = None
    target_user_id: int | None = None
    department_id: int | None = None
    action: str
    old_value: str | None = None
    new_value: str | None = None
    note: str | None = None
    created_at: datetime
