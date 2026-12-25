"""Complaint, analysis, assignment, recommendation, and history schemas."""

from datetime import datetime
import json
from typing import Any
from pydantic import BaseModel, ConfigDict, Field

from app.core.constants import ComplaintStatus, SeverityLevel


class ComplaintCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, max_length=200)
    complaint_text: str = Field(min_length=5, max_length=5000)
    location: str | None = Field(default=None, max_length=120)


class StatusUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: ComplaintStatus
    resolution_notes: str | None = Field(default=None, max_length=2000)


class AssignmentUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    department_id: int | None = None
    assigned_to_user_id: int | None = None
    notes: str | None = Field(default=None, max_length=1000)


class StaffNoteCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    note: str = Field(min_length=2, max_length=2000)
    mark_as_resolution_note: bool = False


class HumanReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    corrected_category: str | None = Field(default=None, min_length=2, max_length=60)
    corrected_severity: SeverityLevel | None = None
    corrected_department_id: int | None = None
    review_note: str | None = Field(default=None, max_length=1000)
    clear_human_review_flag: bool = True


class ComplaintAnalysisResponse(BaseModel):
    predicted_category: str
    confidence_score: float
    is_low_confidence: bool
    top_predictions: list[dict[str, Any]]
    model_name: str
    model_version: str
    severity_level: SeverityLevel
    severity_reason: str
    matched_rules: list[str]
    safety_indicator_triggered: bool
    escalation_threshold_hours: int
    sentiment_enabled: bool
    sentiment_label: str | None = None
    sentiment_score: float | None = None
    is_possible_duplicate: bool
    max_similarity_score: float
    duplicate_matches: list[dict[str, Any]]
    reviewed_by_user_id: int | None = None
    reviewed_at: datetime | None = None
    review_note: str | None = None

    @classmethod
    def from_orm_model(cls, model) -> "ComplaintAnalysisResponse":
        return cls(
            predicted_category=model.predicted_category,
            confidence_score=model.confidence_score,
            is_low_confidence=model.is_low_confidence,
            top_predictions=json.loads(model.top_predictions_json or "[]"),
            model_name=model.model_name,
            model_version=model.model_version,
            severity_level=model.severity_level,
            severity_reason=model.severity_reason,
            matched_rules=json.loads(model.matched_rules_json or "[]"),
            safety_indicator_triggered=model.safety_indicator_triggered,
            escalation_threshold_hours=model.escalation_threshold_hours,
            sentiment_enabled=model.sentiment_enabled,
            sentiment_label=model.sentiment_label,
            sentiment_score=model.sentiment_score,
            is_possible_duplicate=model.is_possible_duplicate,
            max_similarity_score=model.max_similarity_score,
            duplicate_matches=json.loads(model.duplicate_matches_json or "[]"),
            reviewed_by_user_id=model.reviewed_by_user_id,
            reviewed_at=model.reviewed_at,
            review_note=model.review_note,
        )


class RecommendationResponse(BaseModel):
    category: str
    severity: SeverityLevel
    department_name: str
    rule_code: str
    recommended_actions: list[str]
    guidance_summary: str

    @classmethod
    def from_orm_model(cls, model) -> "RecommendationResponse":
        return cls(
            category=model.category,
            severity=model.severity,
            department_name=model.department_name,
            rule_code=model.rule_code,
            recommended_actions=json.loads(model.recommended_actions_json or "[]"),
            guidance_summary=model.guidance_summary,
        )


class AssignmentResponse(BaseModel):
    id: int
    department_id: int
    department_name: str | None = None
    assigned_to_user_id: int | None = None
    assigned_to_name: str | None = None
    assigned_by_user_id: int | None = None
    notes: str | None = None
    is_active: bool
    created_at: datetime


class ComplaintHistoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    complaint_id: int
    actor_user_id: int | None = None
    action: str
    field_name: str | None = None
    old_value: str | None = None
    new_value: str | None = None
    note: str | None = None
    created_at: datetime


class ComplaintResponse(BaseModel):
    id: int
    student_id: int
    student_name: str | None = None
    department_id: int | None = None
    department_name: str | None = None
    title: str | None = None
    raw_text: str
    normalized_text: str
    location: str | None = None
    category: str
    severity: SeverityLevel
    status: ComplaintStatus
    needs_human_review: bool
    safety_flagged: bool
    possible_duplicate: bool
    resolution_notes: str | None = None
    resolved_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    analysis: ComplaintAnalysisResponse | None = None
    recommendation: RecommendationResponse | None = None
    active_assignment: AssignmentResponse | None = None

    @classmethod
    def from_orm_model(cls, complaint) -> "ComplaintResponse":
        active_assign = None
        for assign in complaint.assignments or []:
            if assign.is_active:
                active_assign = AssignmentResponse(
                    id=assign.id,
                    department_id=assign.department_id,
                    department_name=assign.department.name if assign.department else None,
                    assigned_to_user_id=assign.assigned_to_user_id,
                    assigned_to_name=assign.assigned_to.full_name if assign.assigned_to else None,
                    assigned_by_user_id=assign.assigned_by_user_id,
                    notes=assign.notes,
                    is_active=assign.is_active,
                    created_at=assign.created_at,
                )
                break

        return cls(
            id=complaint.id,
            student_id=complaint.student_id,
            student_name=complaint.student.full_name if complaint.student else None,
            department_id=complaint.department_id,
            department_name=complaint.department.name if complaint.department else None,
            title=complaint.title,
            raw_text=complaint.raw_text,
            normalized_text=complaint.normalized_text,
            location=complaint.location,
            category=complaint.category,
            severity=complaint.severity,
            status=complaint.status,
            needs_human_review=complaint.needs_human_review,
            safety_flagged=complaint.safety_flagged,
            possible_duplicate=complaint.possible_duplicate,
            resolution_notes=complaint.resolution_notes,
            resolved_at=complaint.resolved_at,
            created_at=complaint.created_at,
            updated_at=complaint.updated_at,
            analysis=ComplaintAnalysisResponse.from_orm_model(complaint.analysis) if complaint.analysis else None,
            recommendation=RecommendationResponse.from_orm_model(complaint.recommendation)
            if complaint.recommendation
            else None,
            active_assignment=active_assign,
        )
