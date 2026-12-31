import logging

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.interval import IntervalTrigger

from app.core.database import SessionLocal
from app.models.user import User
from app.services.notification_service import evaluate_user_reminders

logger = logging.getLogger(__name__)

_scheduler: BackgroundScheduler | None = None


def run_reminder_sweep() -> int:
    """Evaluate due reminders for all active users inside a clean DB session."""
    db = SessionLocal()
    created_total = 0
    try:
        active_users = db.query(User).filter(User.is_active.is_(True)).all()
        for user in active_users:
            created = evaluate_user_reminders(db, user)
            created_total += len(created)
    except Exception as exc:
        logger.warning("Scheduled reminder sweep error: %s", exc)
    finally:
        db.close()
    return created_total


def start_notification_scheduler() -> None:
    """Start APScheduler background polling every 15 minutes."""
    global _scheduler
    if _scheduler is not None and _scheduler.running:
        return
    _scheduler = BackgroundScheduler(timezone="UTC")
    _scheduler.add_job(
        run_reminder_sweep,
        trigger=IntervalTrigger(minutes=15),
        id="fittrack_reminder_sweep",
        replace_existing=True,
        max_instances=1,
    )
    _scheduler.start()


def stop_notification_scheduler() -> None:
    """Gracefully shut down APScheduler on application exit."""
    global _scheduler
    if _scheduler is not None and _scheduler.running:
        _scheduler.shutdown(wait=False)
    _scheduler = None
