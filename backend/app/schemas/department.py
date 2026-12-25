"""Department schemas."""

from datetime import datetime
from pydantic import BaseModel, ConfigDict, EmailStr, Field


class DepartmentPublicResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    code: str
    category_key: str | None = None
    description: str | None = None


class DepartmentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    code: str
    category_key: str | None = None
    description: str | None = None
    contact_email: EmailStr | None = None
    escalation_hours: int
    is_active: bool
    created_at: datetime
    updated_at: datetime


class DepartmentCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=2, max_length=120)
    code: str = Field(min_length=2, max_length=40, pattern=r"^[A-Za-z0-9_-]+$")
    category_key: str | None = Field(default=None, max_length=60)
    description: str | None = Field(default=None, max_length=500)
    contact_email: EmailStr | None = None
    escalation_hours: int = Field(default=24, ge=1, le=720)


class DepartmentUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=2, max_length=120)
    category_key: str | None = Field(default=None, max_length=60)
    description: str | None = Field(default=None, max_length=500)
    contact_email: EmailStr | None = None
    escalation_hours: int | None = Field(default=None, ge=1, le=720)
    is_active: bool | None = None
