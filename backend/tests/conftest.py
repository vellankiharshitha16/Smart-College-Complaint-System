"""Shared pytest fixtures using an isolated SQLite test database."""

from pathlib import Path
import sys
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import Settings
from app.core.constants import UserRole
from app.core.security import hash_password
from app.database.session import build_engine, get_db
from app.main import create_app
from app.models.user import User


@pytest.fixture()
def test_context(tmp_path: Path):
    test_db_path = tmp_path / "test_complaints.db"
    model_dir = tmp_path / "model_artifacts"

    settings = Settings(
        APP_ENV="test",
        JWT_SECRET_KEY="test-only-ephemeral-secret-key-at-least-32-chars",
        DATABASE_URL=f"sqlite:///{test_db_path.as_posix()}",
        DATASET_PATH=str(PROJECT_ROOT / "combined_college_complaints_dataset.csv"),
        NLP_MODEL_DIR=str(model_dir),
        ENABLE_SCHEDULER=False,
        ENABLE_GEMINI_REPORTING=False,
        ENABLE_SENTIMENT_ANALYSIS=False,
        CLASSIFIER_CONFIDENCE_THRESHOLD=0.55,
        DUPLICATE_SIMILARITY_THRESHOLD=0.80,
    )

    test_engine = build_engine(settings.DATABASE_URL)
    TestSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine, future=True)

    app = create_app(
        settings_override=settings,
        db_engine=test_engine,
        session_factory=TestSessionLocal,
    )

    def override_get_db():
        db = TestSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as client:
        # Seed one test admin user directly in the isolated test DB
        with TestSessionLocal() as db:
            admin = User(
                full_name="Test Admin",
                email="admin@test.edu",
                hashed_password=hash_password("AdminPass123!"),
                role=UserRole.ADMIN,
                is_active=True,
            )
            db.add(admin)
            db.commit()

        yield {
            "client": client,
            "session_factory": TestSessionLocal,
            "settings": settings,
            "app": app,
        }

    test_engine.dispose()


def login_headers(client: TestClient, email: str, password: str) -> dict[str, str]:
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
