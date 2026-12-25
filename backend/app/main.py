"""FastAPI application entrypoint."""

from contextlib import asynccontextmanager
import logging
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import pandas as pd

from app.core.config import Settings, get_settings
from app.core.logging_config import configure_logging
from app.database.init_db import initialize_database
from app.database.session import SessionLocal, engine
from app.routes import admin, auth, complaints, staff
from app.services.nlp.classifier import ComplaintClassifierService
from app.services.nlp.similarity import DuplicateDetectorService
from app.services.reporting.scheduler import scheduler_manager

logger = logging.getLogger("complaint_system.main")


def create_app(
    settings_override: Settings | None = None,
    db_engine=None,
    session_factory=None,
) -> FastAPI:
    cfg = settings_override or get_settings()
    active_engine = db_engine or engine
    active_session_factory = session_factory or SessionLocal
    configure_logging(cfg.DEBUG)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        with active_session_factory() as db:
            initialize_database(db, target_engine=active_engine, settings=cfg)

        model_dir = Path(cfg.NLP_MODEL_DIR)
        dataset_path = Path(cfg.DATASET_PATH)

        classifier_service = ComplaintClassifierService(
            model_dir=model_dir,
            dataset_path=dataset_path,
            confidence_threshold=cfg.CLASSIFIER_CONFIDENCE_THRESHOLD,
        )
        classifier_service.ensure_loaded()

        duplicate_service = DuplicateDetectorService(
            cache_path=model_dir / "duplicate_index.joblib",
        )
        if not duplicate_service.load_cache() and dataset_path.exists():
            df = pd.read_csv(dataset_path)
            if "complaint" in df.columns:
                duplicate_service.initialize_from_corpus(df["complaint"].dropna().astype(str).tolist())

        app.state.classifier_service = classifier_service
        app.state.duplicate_service = duplicate_service
        app.state.settings = cfg
        app.state.session_factory = active_session_factory

        scheduler_manager.start(cfg)
        try:
            yield
        finally:
            scheduler_manager.stop()

    app = FastAPI(
        title=cfg.APP_NAME,
        version="1.0.0",
        description=(
            "Backend API for Smart College Complaint Severity Detection & Intelligent Routing System. "
            "Combines TF-IDF category classification, explainable rule-based severity triage, "
            "TF-IDF duplicate detection, deterministic department routing, and SQL/Pandas analytics."
        ),
        lifespan=lifespan,
    )

    if settings_override is not None:
        app.dependency_overrides[get_settings] = lambda: cfg

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins_list(),
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.exception_handler(HTTPException)
    async def http_exception_handler(request: Request, exc: HTTPException) -> JSONResponse:
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content={"detail": "Validation failed.", "errors": exc.errors()},
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled error on %s %s", request.method, request.url.path)
        return JSONResponse(
            status_code=500,
            content={"detail": "An internal server error occurred."},
        )

    @app.get("/health", tags=["Health"])
    def health_check() -> dict[str, str]:
        return {"status": "ok"}

    api_prefix = cfg.API_V1_PREFIX.rstrip("/")
    app.include_router(auth.router, prefix=api_prefix)
    app.include_router(complaints.router, prefix=api_prefix)
    app.include_router(staff.router, prefix=api_prefix)
    app.include_router(admin.router, prefix=api_prefix)

    return app


app = create_app()
