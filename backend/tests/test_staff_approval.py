"""Tests for staff registration requests, pending/rejected restrictions, admin approval, and audit logs."""

from app.core.constants import ApprovalStatus, UserRole
from app.core.security import create_access_token
from tests.conftest import login_headers


def test_staff_registration_pending_restrictions_and_admin_approval(test_context):
    client = test_context["client"]
    settings = test_context["settings"]
    admin_headers = login_headers(client, "admin@test.edu", "AdminPass123!")

    depts = client.get("/api/admin/departments", headers=admin_headers).json()
    it_dept = next(d for d in depts if d["category_key"] == "Internet")
    lib_dept = next(d for d in depts if d["category_key"] == "Library")

    # Public staff registration must reject role/approval_status injection
    bad_req = client.post(
        "/api/auth/register/staff",
        json={
            "full_name": "Bad Staff",
            "email": "badstaff@college.edu",
            "password": "Password123!",
            "role": "admin",
        },
    )
    assert bad_req.status_code == 422

    # Valid staff registration request creates pending inactive account with no access token
    req_resp = client.post(
        "/api/auth/register/staff",
        json={
            "full_name": "Pending Staff",
            "email": "pending.staff@college.edu",
            "password": "StaffPassword123!",
            "requested_department_id": it_dept["id"],
            "request_note": "IT Helpdesk Coordinator",
        },
    )
    assert req_resp.status_code == 201, req_resp.text
    req_data = req_resp.json()
    assert "access_token" not in req_data
    staff_user = req_data["user"]
    staff_id = staff_user["id"]
    assert staff_user["role"] == UserRole.STAFF.value
    assert staff_user["approval_status"] == ApprovalStatus.PENDING.value
    assert staff_user["is_active"] is False
    assert staff_user["department_id"] is None
    assert staff_user["requested_department_id"] == it_dept["id"]

    # Pending staff cannot log in
    login_resp = client.post(
        "/api/auth/login",
        json={"email": "pending.staff@college.edu", "password": "StaffPassword123!"},
    )
    assert login_resp.status_code == 403

    # Even with a signed JWT for that user id, pending staff cannot access /me or /api/staff/complaints
    forged_or_early_token = create_access_token(subject=staff_id, role=UserRole.STAFF, settings=settings)
    early_headers = {"Authorization": f"Bearer {forged_or_early_token}"}
    assert client.get("/api/auth/me", headers=early_headers).status_code == 401
    assert client.get("/api/staff/complaints", headers=early_headers).status_code == 401

    # Student cannot list or approve staff requests
    client.post(
        "/api/auth/register",
        json={"full_name": "Regular Student", "email": "regstud@student.edu", "password": "Password123!"},
    )
    stud_headers = login_headers(client, "regstud@student.edu", "Password123!")
    assert client.get("/api/admin/staff-requests", headers=stud_headers).status_code == 403
    assert (
        client.post(
            f"/api/admin/staff-requests/{staff_id}/approve",
            headers=stud_headers,
            json={"department_id": it_dept["id"]},
        ).status_code
        == 403
    )

    # Admin lists pending requests
    pending_list = client.get("/api/admin/staff-requests?approval_status=pending", headers=admin_headers).json()
    assert any(u["id"] == staff_id for u in pending_list)

    # Admin must assign a valid department when approving
    missing_dept = client.post(
        f"/api/admin/staff-requests/{staff_id}/approve",
        headers=admin_headers,
        json={},
    )
    assert missing_dept.status_code == 422

    # Admin approves and assigns Library department (can differ from requested department)
    approve_resp = client.post(
        f"/api/admin/staff-requests/{staff_id}/approve",
        headers=admin_headers,
        json={"department_id": lib_dept["id"], "note": "Approved for Library desk"},
    )
    assert approve_resp.status_code == 200, approve_resp.text
    approved_user = approve_resp.json()
    assert approved_user["approval_status"] == "approved"
    assert approved_user["is_active"] is True
    assert approved_user["department_id"] == lib_dept["id"]

    # Approved staff can now log in and access staff endpoint scoped to Library department
    staff_headers = login_headers(client, "pending.staff@college.edu", "StaffPassword123!")
    assert client.get("/api/staff/complaints", headers=staff_headers).status_code == 200

    # Student submits an Internet complaint and a Library complaint; approved staff only sees Library
    client.post(
        "/api/complaints",
        headers=stud_headers,
        json={"complaint_text": "Campus WiFi is disconnected in main block"},
    )
    lib_comp = client.post(
        "/api/complaints",
        headers=stud_headers,
        json={"complaint_text": "Library books are missing from shelf"},
    ).json()

    staff_visible = client.get("/api/staff/complaints", headers=staff_headers).json()
    assert len(staff_visible) == 1
    assert staff_visible[0]["id"] == lib_comp["id"]

    # Approved staff cannot change roles or approve other staff
    assert (
        client.patch(
            f"/api/admin/users/{staff_id}/role",
            headers=staff_headers,
            json={"role": "admin"},
        ).status_code
        == 403
    )

    # Audit log contains request and approval entries
    audits = client.get("/api/admin/audit-logs", headers=admin_headers).json()
    actions = [a["action"] for a in audits]
    assert "staff_registration_requested" in actions
    assert "staff_request_approved" in actions


def test_staff_rejection_and_unauthorized_role_change_prevention(test_context):
    client = test_context["client"]
    settings = test_context["settings"]
    admin_headers = login_headers(client, "admin@test.edu", "AdminPass123!")

    req = client.post(
        "/api/auth/register/staff",
        json={
            "full_name": "Rejected Applicant",
            "email": "rejected.staff@college.edu",
            "password": "Password123!",
        },
    )
    assert req.status_code == 201
    uid = req.json()["user"]["id"]

    # Pending user cannot be promoted directly via /admin/users/{id}/role
    depts = client.get("/api/admin/departments", headers=admin_headers).json()
    assert (
        client.patch(
            f"/api/admin/users/{uid}/role",
            headers=admin_headers,
            json={"role": "staff", "department_id": depts[0]["id"]},
        ).status_code
        == 400
    )

    # Admin rejects staff request
    rej = client.post(
        f"/api/admin/staff-requests/{uid}/reject",
        headers=admin_headers,
        json={"note": "Not an authorized faculty/staff email."},
    )
    assert rej.status_code == 200
    assert rej.json()["approval_status"] == "rejected"
    assert rej.json()["is_active"] is False
    assert rej.json()["department_id"] is None

    # Rejected staff cannot log in or access endpoints
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "rejected.staff@college.edu", "password": "Password123!"},
        ).status_code
        == 403
    )
    tok = create_access_token(subject=uid, role=UserRole.STAFF, settings=settings)
    assert client.get("/api/staff/complaints", headers={"Authorization": f"Bearer {tok}"}).status_code == 401

    # Cannot approve an already rejected request
    assert (
        client.post(
            f"/api/admin/staff-requests/{uid}/approve",
            headers=admin_headers,
            json={"department_id": depts[0]["id"]},
        ).status_code
        == 400
    )

    audits = client.get("/api/admin/audit-logs?action=staff_request_rejected", headers=admin_headers).json()
    assert len(audits) == 1
    assert audits[0]["target_user_id"] == uid
