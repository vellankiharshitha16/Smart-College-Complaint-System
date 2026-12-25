"""Tests for registration, Argon2 hashing, JWT authentication, and RBAC."""

from app.core.constants import UserRole
from app.core.security import hash_password, verify_password
from tests.conftest import login_headers


def test_argon2_password_hashing():
    raw = "StrongStudentPass!99"
    hashed = hash_password(raw)
    assert hashed.startswith("$argon2")
    assert hashed != raw
    assert verify_password(raw, hashed) is True
    assert verify_password("WrongPassword", hashed) is False


def test_student_registration_login_and_me(test_context):
    client = test_context["client"]

    # Public registration must reject attempts to inject role=admin
    bad_reg = client.post(
        "/api/auth/register",
        json={
            "full_name": "Attacker",
            "email": "attacker@student.edu",
            "password": "Password123!",
            "role": "admin",
        },
    )
    assert bad_reg.status_code == 422

    # Valid registration creates student only and never exposes password hash
    reg = client.post(
        "/api/auth/register",
        json={
            "full_name": "Alice Student",
            "email": "alice@student.edu",
            "password": "Password123!",
        },
    )
    assert reg.status_code == 201, reg.text
    data = reg.json()
    assert data["user"]["role"] == UserRole.STUDENT.value
    assert "hashed_password" not in data["user"]
    assert "password" not in data["user"]

    # Duplicate email returns 409
    dup = client.post(
        "/api/auth/register",
        json={
            "full_name": "Alice Clone",
            "email": "alice@student.edu",
            "password": "Password123!",
        },
    )
    assert dup.status_code == 409

    # Login and /me
    headers = login_headers(client, "alice@student.edu", "Password123!")
    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["email"] == "alice@student.edu"
    assert me.json()["role"] == "student"


def test_jwt_validation_and_role_restrictions(test_context):
    client = test_context["client"]

    # Unauthenticated access rejected
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/complaints/my").status_code == 401

    # Invalid token rejected
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer invalid.jwt.token"}).status_code == 401

    # Register student
    client.post(
        "/api/auth/register",
        json={"full_name": "Bob Student", "email": "bob@student.edu", "password": "Password123!"},
    )
    student_headers = login_headers(client, "bob@student.edu", "Password123!")

    # Student blocked from staff and admin endpoints
    assert client.get("/api/staff/complaints", headers=student_headers).status_code == 403
    assert client.get("/api/admin/complaints", headers=student_headers).status_code == 403
    assert client.get("/api/admin/analytics/daily", headers=student_headers).status_code == 403

    # Admin creates staff user assigned to IT Support
    admin_headers = login_headers(client, "admin@test.edu", "AdminPass123!")
    depts = client.get("/api/admin/departments", headers=admin_headers).json()
    it_dept = next(d for d in depts if d["category_key"] == "Internet")

    create_staff = client.post(
        "/api/admin/users",
        headers=admin_headers,
        json={
            "full_name": "IT Staff",
            "email": "itstaff@college.edu",
            "password": "StaffPass123!",
            "role": "staff",
            "department_id": it_dept["id"],
        },
    )
    assert create_staff.status_code == 201, create_staff.text
    staff_headers = login_headers(client, "itstaff@college.edu", "StaffPass123!")

    # Staff can access staff endpoint, blocked from admin endpoint
    assert client.get("/api/staff/complaints", headers=staff_headers).status_code == 200
    assert client.get("/api/admin/complaints", headers=staff_headers).status_code == 403


def test_admin_can_promote_student_to_staff_and_admin(test_context):
    client = test_context["client"]
    admin_headers = login_headers(client, "admin@test.edu", "AdminPass123!")

    reg = client.post(
        "/api/auth/register",
        json={"full_name": "Promote Me", "email": "promote@student.edu", "password": "Password123!"},
    )
    assert reg.status_code == 201
    user_id = reg.json()["user"]["id"]

    depts = client.get("/api/admin/departments", headers=admin_headers).json()
    hostel_dept = next(d for d in depts if d["category_key"] == "Hostel")

    to_staff = client.patch(
        f"/api/admin/users/{user_id}/role",
        headers=admin_headers,
        json={"role": "staff", "department_id": hostel_dept["id"]},
    )
    assert to_staff.status_code == 200
    assert to_staff.json()["role"] == "staff"
    assert to_staff.json()["department_id"] == hostel_dept["id"]

    to_admin = client.patch(
        f"/api/admin/users/{user_id}/role",
        headers=admin_headers,
        json={"role": "admin"},
    )
    assert to_admin.status_code == 200
    assert to_admin.json()["role"] == "admin"
    assert to_admin.json()["department_id"] is None

    health = client.get("/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok"}


def test_cors_and_jwt_secret_production_guard(test_context):
    import pytest
    from app.core.config import Settings

    client = test_context["client"]

    # CORS preflight from configured origin
    preflight = client.options(
        "/api/auth/login",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert preflight.status_code == 200
    assert preflight.headers.get("access-control-allow-origin") == "http://localhost:5173"

    # Production environment rejects missing, placeholder, or short JWT_SECRET_KEY
    prod_cfg = Settings(_env_file=None, APP_ENV="production", JWT_SECRET_KEY="CHANGE_ME_PLACEHOLDER")
    with pytest.raises(RuntimeError):
        prod_cfg.get_jwt_secret()

    short_prod_cfg = Settings(_env_file=None, APP_ENV="production", JWT_SECRET_KEY="too-short-secret")
    with pytest.raises(RuntimeError):
        short_prod_cfg.get_jwt_secret()

    # Public active departments list is readable without exposing contact_email
    pub_depts = client.get("/api/auth/departments")
    assert pub_depts.status_code == 200
    assert len(pub_depts.json()) == 12
    assert "contact_email" not in pub_depts.json()[0]

    # Development environment falls back to non-empty runtime ephemeral secret
    dev_cfg = Settings(_env_file=None, APP_ENV="development", JWT_SECRET_KEY="")
    assert len(dev_cfg.get_jwt_secret()) >= 32
