"""Deterministic Python department routing service."""

from sqlalchemy.orm import Session

from app.core.constants import DEFAULT_DEPARTMENT_MAPPINGS
from app.models.department import Department


def resolve_department_for_category(db: Session, category: str) -> Department | None:
    """Resolve the active department mapped to a complaint category.

    Reads admin-editable Department records first and falls back to Administrative Office.
    """
    dept = (
        db.query(Department)
        .filter(Department.category_key == category, Department.is_active.is_(True))
        .first()
    )
    if dept is not None:
        return dept

    default_meta = DEFAULT_DEPARTMENT_MAPPINGS.get(category)
    if default_meta:
        dept = (
            db.query(Department)
            .filter(Department.code == default_meta["code"], Department.is_active.is_(True))
            .first()
        )
        if dept is not None:
            return dept

    # Safe fallback to Administrative Office
    return (
        db.query(Department)
        .filter(Department.category_key == "Administration", Department.is_active.is_(True))
        .first()
    )
