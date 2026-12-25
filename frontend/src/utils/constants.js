export const USER_ROLES = {
  STUDENT: "student",
  STAFF: "staff",
  ADMIN: "admin",
};

export const APPROVAL_STATUS = {
  APPROVED: "approved",
  PENDING: "pending",
  REJECTED: "rejected",
};

export const SEVERITY_LEVELS = ["Critical", "High", "Medium", "Low"];

export const COMPLAINT_STATUSES = [
  "Submitted",
  "Under Review",
  "Assigned",
  "In Progress",
  "Resolved",
  "Rejected",
  "Reopened",
];

export const CATEGORIES = [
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
];

export const ALLOWED_STAFF_TRANSITIONS = {
  Submitted: ["Under Review", "Assigned", "Rejected"],
  "Under Review": ["Assigned", "In Progress", "Rejected", "Resolved"],
  Assigned: ["Under Review", "In Progress", "Resolved", "Rejected"],
  "In Progress": ["Resolved", "Rejected", "Under Review"],
  Resolved: ["Reopened"],
  Rejected: ["Reopened", "Under Review"],
  Reopened: ["Under Review", "Assigned", "In Progress", "Resolved", "Rejected"],
};

export const DEFAULT_PAGE_SIZE = 10;
