# Smart College Complaint Severity Detection & Intelligent Routing System — Backend

## Architecture Overview
- **Framework**: FastAPI + Pydantic v2 + SQLAlchemy 2.x + SQLite
- **Auth & RBAC**: Argon2 password hashing (`argon2-cffi`), JWT (`PyJWT`), strict role enforcement (`student`, `staff`, `admin`)
- **NLP Category Classifier**: TF-IDF (`ngram_range=(1, 2)`) with Logistic Regression vs Linear SVM comparison evaluated via `StratifiedGroupKFold` on template-clustered deduplicated data from `combined_college_complaints_dataset.csv`
- **Severity Engine**: Deterministic, admin-configurable Python rule-based triage (`Critical`, `High`, `Medium`, `Low`), strictly independent of sentiment, with safety-indicator escalation
- **Duplicate Detection**: Cached TF-IDF + cosine similarity (no automatic deletion/merging)
- **Analytics & Reporting**: Python/SQL/Pandas daily & monthly statistics, resolution-time stats, period comparisons, optional disabled-by-default APScheduler and optional Gemini narrative adapter

## Setup & Run (Windows PowerShell)

```powershell
# 1. Create virtual environment (Python 3.13 recommended)
python -m venv backend\.venv

# 2. Install dependencies
.\backend\.venv\Scripts\pip.exe install -r backend\requirements.txt

# 3. Configure environment
Copy-Item backend\.env.example backend\.env
# Edit backend\.env and set a strong JWT_SECRET_KEY

# 4. Train & evaluate the NLP classifier
.\backend\.venv\Scripts\python.exe backend\scripts\train_nlp.py

# 5. Create an initial Admin account securely
.\backend\.venv\Scripts\python.exe backend\scripts\seed_admin.py --email admin@college.edu

# 6. Run the FastAPI server
.\backend\.venv\Scripts\uvicorn.exe app.main:app --app-dir backend --reload --host 127.0.0.1 --port 8000

# 7. Run automated tests
.\backend\.venv\Scripts\pytest.exe backend\tests -v
```

## Database Schema & Updates
Tables are initialized idempotently on startup via `app.database.init_db.initialize_database` (`Base.metadata.create_all`).
For production schema evolutions, adopt Alembic migrations pointing at `app.database.base.Base.metadata`.

## API Docs
Once running, Swagger UI is available at `http://127.0.0.1:8000/docs` and OpenAPI JSON at `http://127.0.0.1:8000/openapi.json`.

## Email Notifications (SMTP)
Email notifications are disabled by default (`ENABLE_EMAIL_NOTIFICATIONS=false`). To enable in `backend/.env`:
- Set `ENABLE_EMAIL_NOTIFICATIONS=true`
- Configure `SMTP_HOST`, `SMTP_PORT` (`587` for STARTTLS with `SMTP_USE_TLS=true`, or `465` with `SMTP_USE_SSL=true`), `SMTP_USERNAME`, `SMTP_PASSWORD`, and `SMTP_SENDER_EMAIL`.
- SMTP failures are logged without credentials and never block complaint submission, assignment, or status updates.

## Staff Registration & Admin Approval
- Staff submit registration requests via `POST /api/auth/register/staff` (starts with `approval_status=pending`, `is_active=false`, no login token).
- Admins inspect requests via `GET /api/admin/staff-requests`, approve with a mandatory `department_id` via `POST /api/admin/staff-requests/{user_id}/approve`, or reject via `POST /api/admin/staff-requests/{user_id}/reject`.
- All requests, approvals, rejections, and role changes are recorded in `audit_logs` (`GET /api/admin/audit-logs`).
