"""Analytics, management report, and system rule schemas."""

from datetime import date, datetime
import json
from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field


class ReportGenerateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    report_type: Literal["daily", "monthly"]
    target_date: date | None = None
    year: int | None = Field(default=None, ge=2000, le=2100)
    month: int | None = Field(default=None, ge=1, le=12)


class ManagementReportResponse(BaseModel):
    id: int
    report_type: str
    period_start: date
    period_end: date
    title: str
    metrics: dict[str, Any]
    narrative_summary: str
    generator_mode: str
    generated_by_user_id: int | None = None
    created_at: datetime

    @classmethod
    def from_orm_model(cls, report) -> "ManagementReportResponse":
        return cls(
            id=report.id,
            report_type=report.report_type,
            period_start=report.period_start,
            period_end=report.period_end,
            title=report.title,
            metrics=json.loads(report.metrics_json or "{}"),
            narrative_summary=report.narrative_summary,
            generator_mode=report.generator_mode,
            generated_by_user_id=report.generated_by_user_id,
            created_at=report.created_at,
        )


class SystemRuleResponse(BaseModel):
    rule_key: str
    description: str
    payload: dict[str, Any]
    updated_at: datetime

    @classmethod
    def from_orm_model(cls, rule) -> "SystemRuleResponse":
        return cls(
            rule_key=rule.rule_key,
            description=rule.description,
            payload=json.loads(rule.payload_json or "{}"),
            updated_at=rule.updated_at,
        )


class SystemRuleUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    description: str | None = Field(default=None, max_length=255)
    payload: dict[str, Any]
