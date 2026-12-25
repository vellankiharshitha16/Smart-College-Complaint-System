"""Database initialization and idempotent seeding of default departments and rules."""

import json
import logging
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.constants import ApprovalStatus, DEFAULT_DEPARTMENT_MAPPINGS, UserRole
from app.core.security import hash_password
from app.database.base import Base
from app.database.session import engine as default_engine
import app.models  # noqa: F401
from app.models.department import Department
from app.models.system_rule import SystemRule
from app.models.user import User

logger = logging.getLogger("complaint_system.init_db")


def get_default_severity_rules() -> dict:
    return {
        "escalation_thresholds_hours": {
            "Critical": 2,
            "High": 12,
            "Medium": 24,
            "Low": 72,
        },
        "safety_critical_keywords": [
            "fire",
            "smoke",
            "spark",
            "sparks",
            "short circuit",
            "electrocution",
            "shock",
            "gas leak",
            "chemical spill",
            "collapse",
            "assault",
            "harassment",
            "ragging",
            "threat",
            "weapon",
            "intruder",
            "medical emergency",
            "unconscious",
            "bleeding",
            "injured",
            "injury",
            "food poisoning",
            "contaminated water",
            "live wire",
            "exposed wire",
            "burning smell",
        ],
        "high_severity_keywords": [
            "urgent",
            "emergency",
            "outage",
            "no electricity",
            "power cut",
            "no water",
            "water leakage",
            "flooding",
            "broken lock",
            "cctv not working",
            "theft",
            "stolen",
            "unsafe",
            "hazard",
            "dangerous",
            "spoiled food",
            "worms in food",
            "insects in food",
            "exam conflict",
            "marks missing",
            "server down",
            "completely down",
            "not working for days",
            "severe",
        ],
        "medium_severity_keywords": [
            "slow",
            "intermittent",
            "delay",
            "delayed",
            "broken",
            "damaged",
            "malfunctioning",
            "dirty",
            "unclean",
            "hygiene",
            "noise",
            "crowded",
            "late",
            "unavailable",
            "missing",
            "incorrect",
            "not updated",
            "inconvenience",
        ],
        "low_severity_keywords": [
            "suggestion",
            "request",
            "minor",
            "cosmetic",
            "paint",
            "feedback",
            "inquiry",
            "clarification",
        ],
        "safety_categories_boost": ["Security", "Electrical", "Laboratory"],
    }


def get_default_recommendation_rules() -> dict:
    return {
        "category_actions": {
            "Academics": [
                "Verify course, exam, or grading record with the concerned faculty coordinator.",
                "Log academic schedule or portal discrepancy for departmental review.",
                "Update the student via complaint status notes once verified.",
            ],
            "Administration": [
                "Locate the referenced administrative request or student record.",
                "Verify processing status and missing documentation if any.",
                "Provide a documented status update through the complaint portal.",
            ],
            "Electrical": [
                "Inspect the reported electrical fixture, circuit, or backup supply.",
                "Isolate any exposed wiring or hazard before repair if safety-flagged.",
                "Confirm restoration and safety check before marking resolved.",
            ],
            "Facilities": [
                "Assign housekeeping or facility inspection staff to verify the site.",
                "Schedule cleaning, plumbing, or water-quality remediation as required.",
                "Record completion details in resolution notes.",
            ],
            "Food / Mess": [
                "Inspect mess kitchen, storage, or serving area for the reported issue.",
                "Review hygiene compliance and food sample records if contamination is alleged.",
                "Document corrective action taken with mess management.",
            ],
            "Hostel": [
                "Coordinate with the hostel block warden/caretaker for physical inspection.",
                "Prioritize room security, water, or essential utility repairs.",
                "Confirm resolution with the resident student.",
            ],
            "Infrastructure": [
                "Inspect reported structural, classroom, or furniture damage.",
                "Cordon off unsafe areas if structural risk is suspected.",
                "Schedule civil or maintenance work order.",
            ],
            "Internet": [
                "Check campus router, access point, or network switch status for the location.",
                "Test authentication and bandwidth logs.",
                "Notify student once connectivity is verified.",
            ],
            "Laboratory": [
                "Inspect lab workstation, instrument, or software environment.",
                "Verify lab safety compliance if chemicals, fumes, or electrical equipment are involved.",
                "Schedule replacement or IT/maintenance support.",
            ],
            "Library": [
                "Check catalog availability, digital access, or reading-room conditions.",
                "Address noise or seating compliance with library floor staff.",
                "Update complaint notes with available resources or actions.",
            ],
            "Security": [
                "Dispatch campus security personnel to assess the reported location.",
                "Review CCTV coverage or access control logs if applicable.",
                "Escalate immediately to senior administration if safety indicators are triggered.",
            ],
            "Transport": [
                "Verify route schedule, vehicle condition, or driver log with transport office.",
                "Inspect vehicle safety issues before next scheduled trip if flagged.",
                "Communicate route or schedule updates clearly.",
            ],
        },
        "severity_prefixes": {
            "Critical": "IMMEDIATE HUMAN REVIEW REQUIRED: Escalate to department lead and safety officer without delay.",
            "High": "Priority triage recommended: Assign to responsible staff and inspect promptly.",
            "Medium": "Standard department workflow: Triage, assign, and track to resolution.",
            "Low": "Routine queue: Review during regular department operations.",
        },
    }


def seed_default_departments(db: Session) -> None:
    existing_by_cat = {
        dept.category_key: dept
        for dept in db.query(Department).all()
        if dept.category_key
    }
    existing_by_name = {dept.name: dept for dept in db.query(Department).all()}

    changed = False
    for category_key, meta in DEFAULT_DEPARTMENT_MAPPINGS.items():
        if category_key in existing_by_cat or meta["name"] in existing_by_name:
            continue
        dept = Department(
            name=str(meta["name"]),
            code=str(meta["code"]),
            category_key=category_key,
            description=str(meta["description"]),
            escalation_hours=int(meta["escalation_hours"]),
            is_active=True,
        )
        db.add(dept)
        changed = True
    if changed:
        db.commit()


def seed_default_rules(db: Session) -> None:
    defaults = [
        (
            "severity_rules",
            "Configurable keyword indicators and escalation thresholds for rule-based severity detection.",
            get_default_severity_rules(),
        ),
        (
            "recommendation_rules",
            "Configurable category and severity action templates for deterministic recommendations.",
            get_default_recommendation_rules(),
        ),
    ]
    changed = False
    for key, desc, payload in defaults:
        if not db.query(SystemRule).filter(SystemRule.rule_key == key).first():
            db.add(
                SystemRule(
                    rule_key=key,
                    description=desc,
                    payload_json=json.dumps(payload),
                )
            )
            changed = True
    if changed:
        db.commit()


def bootstrap_admin_from_env(db: Session, settings: Settings) -> None:
    email = (settings.BOOTSTRAP_ADMIN_EMAIL or "").strip().lower()
    password = settings.BOOTSTRAP_ADMIN_PASSWORD or ""
    if not email or not password:
        return
    if len(password) < 8:
        logger.warning("BOOTSTRAP_ADMIN_PASSWORD is shorter than 8 characters; skipping admin bootstrap.")
        return

    existing = db.query(User).filter(User.email == email).first()
    if existing:
        return

    admin_user = User(
        full_name=settings.BOOTSTRAP_ADMIN_NAME.strip() or "System Administrator",
        email=email,
        hashed_password=hash_password(password),
        role=UserRole.ADMIN,
        approval_status=ApprovalStatus.APPROVED,
        is_active=True,
    )
    db.add(admin_user)
    db.commit()
    logger.info("Bootstrapped initial admin account for %s", email)


def initialize_database(db: Session, target_engine: Engine | None = None, settings: Settings | None = None) -> None:
    eng = target_engine or default_engine
    cfg = settings or get_settings()
    Base.metadata.create_all(bind=eng)
    seed_default_departments(db)
    seed_default_rules(db)
    bootstrap_admin_from_env(db, cfg)
