"""Core domain constants, enums, and state transition rules."""

from enum import Enum


class UserRole(str, Enum):
    STUDENT = "student"
    STAFF = "staff"
    ADMIN = "admin"


class ApprovalStatus(str, Enum):
    APPROVED = "approved"
    PENDING = "pending"
    REJECTED = "rejected"


class ComplaintStatus(str, Enum):
    SUBMITTED = "Submitted"
    UNDER_REVIEW = "Under Review"
    ASSIGNED = "Assigned"
    IN_PROGRESS = "In Progress"
    RESOLVED = "Resolved"
    REJECTED = "Rejected"
    REOPENED = "Reopened"


class SeverityLevel(str, Enum):
    CRITICAL = "Critical"
    HIGH = "High"
    MEDIUM = "Medium"
    LOW = "Low"


CATEGORIES: tuple[str, ...] = (
    "Academics",
    "Administration",
    "Electrical",
    "Facilities",
    "Food / Mess",
    "Hostel",
    "Infrastructure",
    "Internet",
    "Laboratory",
    "Library",
    "Security",
    "Transport",
)

DEFAULT_DEPARTMENT_MAPPINGS: dict[str, dict[str, str | int]] = {
    "Academics": {
        "name": "Academic Department",
        "code": "ACADEMICS",
        "description": "Handles academic, faculty, curriculum, exam, and grading complaints.",
        "escalation_hours": 48,
    },
    "Administration": {
        "name": "Administrative Office",
        "code": "ADMIN_OFFICE",
        "description": "Handles administrative records, certificates, fees, and office procedures.",
        "escalation_hours": 48,
    },
    "Electrical": {
        "name": "Electrical Maintenance",
        "code": "ELECTRICAL",
        "description": "Handles power outages, wiring, lighting, fans, AC, and electrical hazards.",
        "escalation_hours": 12,
    },
    "Facilities": {
        "name": "Facilities Management",
        "code": "FACILITIES",
        "description": "Handles campus cleanliness, restrooms, water supply, and general facilities.",
        "escalation_hours": 24,
    },
    "Food / Mess": {
        "name": "Mess Management",
        "code": "MESS",
        "description": "Handles dining hall hygiene, food quality, menu, and mess operations.",
        "escalation_hours": 12,
    },
    "Hostel": {
        "name": "Hostel Management",
        "code": "HOSTEL",
        "description": "Handles hostel rooms, sanitation, maintenance, and residential issues.",
        "escalation_hours": 24,
    },
    "Infrastructure": {
        "name": "Infrastructure / Maintenance",
        "code": "INFRASTRUCTURE",
        "description": "Handles classrooms, buildings, furniture, roads, and structural repairs.",
        "escalation_hours": 48,
    },
    "Internet": {
        "name": "IT Support",
        "code": "IT_SUPPORT",
        "description": "Handles campus Wi-Fi, LAN, network access, and portal connectivity issues.",
        "escalation_hours": 24,
    },
    "Laboratory": {
        "name": "Laboratory Management",
        "code": "LABORATORY",
        "description": "Handles lab equipment, lab computers, software, and lab safety.",
        "escalation_hours": 24,
    },
    "Library": {
        "name": "Library Management",
        "code": "LIBRARY",
        "description": "Handles library books, seating, noise, digital resources, and timings.",
        "escalation_hours": 48,
    },
    "Security": {
        "name": "Campus Security",
        "code": "SECURITY",
        "description": "Handles campus safety, unauthorized access, CCTV, and emergency security issues.",
        "escalation_hours": 4,
    },
    "Transport": {
        "name": "Transport Department",
        "code": "TRANSPORT",
        "description": "Handles college buses, schedules, routes, and transport safety.",
        "escalation_hours": 24,
    },
}

ALLOWED_STATUS_TRANSITIONS: dict[ComplaintStatus, set[ComplaintStatus]] = {
    ComplaintStatus.SUBMITTED: {
        ComplaintStatus.UNDER_REVIEW,
        ComplaintStatus.ASSIGNED,
        ComplaintStatus.REJECTED,
    },
    ComplaintStatus.UNDER_REVIEW: {
        ComplaintStatus.ASSIGNED,
        ComplaintStatus.IN_PROGRESS,
        ComplaintStatus.REJECTED,
        ComplaintStatus.RESOLVED,
    },
    ComplaintStatus.ASSIGNED: {
        ComplaintStatus.UNDER_REVIEW,
        ComplaintStatus.IN_PROGRESS,
        ComplaintStatus.RESOLVED,
        ComplaintStatus.REJECTED,
    },
    ComplaintStatus.IN_PROGRESS: {
        ComplaintStatus.RESOLVED,
        ComplaintStatus.REJECTED,
        ComplaintStatus.UNDER_REVIEW,
    },
    ComplaintStatus.RESOLVED: {
        ComplaintStatus.REOPENED,
    },
    ComplaintStatus.REJECTED: {
        ComplaintStatus.REOPENED,
        ComplaintStatus.UNDER_REVIEW,
    },
    ComplaintStatus.REOPENED: {
        ComplaintStatus.UNDER_REVIEW,
        ComplaintStatus.ASSIGNED,
        ComplaintStatus.IN_PROGRESS,
        ComplaintStatus.RESOLVED,
        ComplaintStatus.REJECTED,
    },
}
