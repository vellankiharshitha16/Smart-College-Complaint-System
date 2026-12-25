"""Tests for ownership, department scoping, routing, status transitions, review, and history."""

from tests.conftest import login_headers


def test_ownership_department_scoping_and_lifecycle(test_context):
    client = test_context["client"]
    admin_headers = login_headers(client, "admin@test.edu", "AdminPass123!")

    # Register two students
    client.post(
        "/api/auth/register",
        json={"full_name": "Student A", "email": "sa@student.edu", "password": "Password123!"},
    )
    client.post(
        "/api/auth/register",
        json={"full_name": "Student B", "email": "sb@student.edu", "password": "Password123!"},
    )
    sa_headers = login_headers(client, "sa@student.edu", "Password123!")
    sb_headers = login_headers(client, "sb@student.edu", "Password123!")

    # Create staff for Electrical Maintenance and Library Management
    depts = client.get("/api/admin/departments", headers=admin_headers).json()
    elec_dept = next(d for d in depts if d["category_key"] == "Electrical")
    lib_dept = next(d for d in depts if d["category_key"] == "Library")

    client.post(
        "/api/admin/users",
        headers=admin_headers,
        json={
            "full_name": "Elec Staff",
            "email": "elec@college.edu",
            "password": "Password123!",
            "role": "staff",
            "department_id": elec_dept["id"],
        },
    )
    client.post(
        "/api/admin/users",
        headers=admin_headers,
        json={
            "full_name": "Lib Staff",
            "email": "lib@college.edu",
            "password": "Password123!",
            "role": "staff",
            "department_id": lib_dept["id"],
        },
    )
    elec_headers = login_headers(client, "elec@college.edu", "Password123!")
    lib_headers = login_headers(client, "lib@college.edu", "Password123!")

    # Student A submits a safety-critical electrical complaint
    create_resp = client.post(
        "/api/complaints",
        headers=sa_headers,
        json={
            "title": "Exposed electrical wire sparking",
            "complaint_text": "Exposed live wire with sparks in electrical switchboard near Block B",
            "location": "Hostel Block B",
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    complaint = create_resp.json()
    cid = complaint["id"]
    assert complaint["safety_flagged"] is True
    assert complaint["severity"] == "Critical"
    assert complaint["department_id"] == elec_dept["id"]

    # Student B cannot view Student A's complaint or history (IDOR check)
    assert client.get(f"/api/complaints/{cid}", headers=sb_headers).status_code == 403
    assert client.get(f"/api/complaints/{cid}/history", headers=sb_headers).status_code == 403

    # Library staff cannot access Electrical complaint
    assert client.get(f"/api/complaints/{cid}", headers=lib_headers).status_code == 403
    assert client.get("/api/staff/complaints", headers=lib_headers).json() == []

    # Electrical staff sees it
    elec_list = client.get("/api/staff/complaints", headers=elec_headers).json()
    assert len(elec_list) == 1
    assert elec_list[0]["id"] == cid

    # Staff cannot jump straight from Under Review to Reopened (invalid transition)
    bad_status = client.patch(
        f"/api/complaints/{cid}/status",
        headers=elec_headers,
        json={"status": "Reopened"},
    )
    assert bad_status.status_code == 400

    # Staff assigns, moves to In Progress, adds note, completes human review, and resolves
    r_assign = client.patch(
        f"/api/complaints/{cid}/assignment",
        headers=elec_headers,
        json={"notes": "Dispatched senior technician"},
    )
    assert r_assign.status_code == 200
    assert r_assign.json()["status"] == "Assigned"

    r_prog = client.patch(
        f"/api/complaints/{cid}/status",
        headers=elec_headers,
        json={"status": "In Progress"},
    )
    assert r_prog.status_code == 200
    assert r_prog.json()["status"] == "In Progress"

    r_note = client.post(
        f"/api/complaints/{cid}/notes",
        headers=elec_headers,
        json={"note": "Isolated circuit and replaced damaged switchboard."},
    )
    assert r_note.status_code == 200

    r_rev = client.patch(
        f"/api/complaints/{cid}/review",
        headers=elec_headers,
        json={"corrected_severity": "High", "review_note": "Confirmed hazard contained."},
    )
    assert r_rev.status_code == 200
    assert r_rev.json()["severity"] == "High"
    assert r_rev.json()["needs_human_review"] is False

    r_res = client.patch(
        f"/api/complaints/{cid}/status",
        headers=elec_headers,
        json={"status": "Resolved", "resolution_notes": "Switchboard replaced and tested."},
    )
    assert r_res.status_code == 200
    assert r_res.json()["status"] == "Resolved"
    assert r_res.json()["resolved_at"] is not None

    # Student A can reopen a Resolved complaint, but cannot mark In Progress
    assert (
        client.patch(
            f"/api/complaints/{cid}/status",
            headers=sa_headers,
            json={"status": "In Progress"},
        ).status_code
        == 403
    )
    reopen = client.patch(
        f"/api/complaints/{cid}/status",
        headers=sa_headers,
        json={"status": "Reopened", "resolution_notes": "Issue recurred after rain."},
    )
    assert reopen.status_code == 200
    assert reopen.json()["status"] == "Reopened"

    # History contains full audit trail
    history = client.get(f"/api/complaints/{cid}/history", headers=sa_headers).json()
    actions = [h["action"] for h in history]
    assert "complaint_submitted" in actions
    assert "safety_escalation_flagged" in actions
    assert "complaint_assigned" in actions
    assert "severity_corrected" in actions
    assert "status_updated" in actions

    # Invalid input handling
    assert (
        client.post("/api/complaints", headers=sa_headers, json={"complaint_text": "hi"}).status_code == 422
    )
    assert client.get("/api/complaints/999999", headers=admin_headers).status_code == 404


def test_sqlalchemy_relationships_and_admin_reroute_and_dept_conflict(test_context):
    from app.models.complaint import Complaint
    from app.models.department import Department
    from app.models.user import User

    client = test_context["client"]
    session_factory = test_context["session_factory"]
    admin_headers = login_headers(client, "admin@test.edu", "AdminPass123!")

    client.post(
        "/api/auth/register",
        json={"full_name": "Rel Student", "email": "rel@student.edu", "password": "Password123!"},
    )
    s_headers = login_headers(client, "rel@student.edu", "Password123!")

    c_resp = client.post(
        "/api/complaints",
        headers=s_headers,
        json={"complaint_text": "Hostel WiFi router is completely down since morning"},
    )
    assert c_resp.status_code == 201
    cid = c_resp.json()["id"]

    depts = client.get("/api/admin/departments", headers=admin_headers).json()
    hostel_dept = next(d for d in depts if d["category_key"] == "Hostel")
    it_dept = next(d for d in depts if d["category_key"] == "Internet")

    # Admin reroutes during review and confirms recommendation & assignment update
    reroute = client.patch(
        f"/api/complaints/{cid}/review",
        headers=admin_headers,
        json={
            "corrected_category": "Hostel",
            "corrected_department_id": hostel_dept["id"],
            "review_note": "Rerouted to hostel network liaison.",
        },
    )
    assert reroute.status_code == 200, reroute.text
    rerouted = reroute.json()
    assert rerouted["department_id"] == hostel_dept["id"]
    assert rerouted["department_name"] == hostel_dept["name"]
    assert rerouted["active_assignment"]["department_id"] == hostel_dept["id"]
    assert rerouted["recommendation"]["department_name"] == hostel_dept["name"]

    # Department rename conflict returns 409 instead of 500
    conflict = client.patch(
        f"/api/admin/departments/{hostel_dept['id']}",
        headers=admin_headers,
        json={"name": it_dept["name"]},
    )
    assert conflict.status_code == 409

    # Verify SQLAlchemy relationships directly
    with session_factory() as db:
        complaint = db.query(Complaint).filter(Complaint.id == cid).first()
        assert complaint is not None
        assert complaint.student.email == "rel@student.edu"
        assert complaint.department.id == hostel_dept["id"]
        assert complaint.analysis is not None
        assert complaint.recommendation is not None
        assert len(complaint.assignments) == 2
        assert len(complaint.history_entries) >= 3

        student_user = db.query(User).filter(User.email == "rel@student.edu").first()
        assert len(student_user.complaints) == 1
        dept_obj = db.query(Department).filter(Department.id == hostel_dept["id"]).first()
        assert any(c.id == cid for c in dept_obj.complaints)
