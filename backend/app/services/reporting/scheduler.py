"""Safe optional APScheduler setup for scheduled daily and monthly reports."""

import logging
from pathlib import Path
from threading import Lock

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger

from app.core.config import Settings
from app.database.session import SessionLocal
from app.services.reporting.report_service import generate_management_report

logger = logging.getLogger("complaint_system.scheduler")


class ReportSchedulerManager:
    """Manages an optional BackgroundScheduler with single-instance file-lock protection."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._scheduler: BackgroundScheduler | None = None
        self._lock_file_handle = None
        self._lock_path: Path | None = None

    def _acquire_process_lock(self, lock_dir: Path) -> bool:
        lock_dir.mkdir(parents=True, exist_ok=True)
        self._lock_path = lock_dir / ".scheduler.lock"
        try:
            import msvcrt  # Windows single-worker advisory lock
            self._lock_file_handle = open(self._lock_path, "a+")
            msvcrt.locking(self._lock_file_handle.fileno(), msvcrt.LK_NBLCK, 1)
            return True
        except Exception:
            if self._lock_file_handle is not None:
                try:
                    self._lock_file_handle.close()
                except Exception:
                    pass
                self._lock_file_handle = None
            return False

    def _run_daily_job(self) -> None:
        with SessionLocal() as db:
            generate_management_report(db, report_type="daily")

    def _run_monthly_job(self) -> None:
        with SessionLocal() as db:
            generate_management_report(db, report_type="monthly")

    def start(self, settings: Settings) -> bool:
        if not settings.ENABLE_SCHEDULER:
            return False

        with self._lock:
            if self._scheduler is not None and self._scheduler.running:
                return False

            if not self._acquire_process_lock(Path(settings.NLP_MODEL_DIR)):
                logger.info("Scheduler lock held by another worker; skipping duplicate scheduler startup.")
                return False

            scheduler = BackgroundScheduler(timezone="UTC")
            scheduler.add_job(
                self._run_daily_job,
                trigger=CronTrigger(
                    hour=settings.DAILY_REPORT_CRON_HOUR,
                    minute=settings.DAILY_REPORT_CRON_MINUTE,
                ),
                id="daily_complaint_report",
                replace_existing=True,
                max_instances=1,
            )
            scheduler.add_job(
                self._run_monthly_job,
                trigger=CronTrigger(
                    day=settings.MONTHLY_REPORT_CRON_DAY,
                    hour=settings.MONTHLY_REPORT_CRON_HOUR,
                    minute=settings.MONTHLY_REPORT_CRON_MINUTE,
                ),
                id="monthly_complaint_report",
                replace_existing=True,
                max_instances=1,
            )
            scheduler.start()
            self._scheduler = scheduler
            logger.info("Report scheduler started.")
            return True

    def stop(self) -> None:
        with self._lock:
            if self._scheduler is not None:
                self._scheduler.shutdown(wait=False)
                self._scheduler = None
            if self._lock_file_handle is not None:
                try:
                    import msvcrt
                    self._lock_file_handle.seek(0)
                    msvcrt.locking(self._lock_file_handle.fileno(), msvcrt.LK_UNLCK, 1)
                except Exception:
                    pass
                try:
                    self._lock_file_handle.close()
                except Exception:
                    pass
                self._lock_file_handle = None


scheduler_manager = ReportSchedulerManager()
