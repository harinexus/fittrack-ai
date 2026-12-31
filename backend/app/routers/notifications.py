from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.notification import (
    NotificationEvaluateRequest,
    NotificationListResponse,
    NotificationPreferenceResponse,
    NotificationPreferenceUpdate,
    NotificationResponse,
    PushSubscriptionRequest,
)
from app.services.notification_service import (
    evaluate_user_reminders,
    get_preferences_response,
    list_notifications,
    mark_all_notifications_read,
    mark_notification_read,
    save_push_subscription,
    update_preferences,
)

router = APIRouter(prefix="/notifications", tags=["Smart Notifications"])


@router.get("/preferences", response_model=NotificationPreferenceResponse)
def read_notification_preferences(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationPreferenceResponse:
    """Fetch user notification preferences and reminder schedule."""
    return get_preferences_response(db, current_user)


@router.put("/preferences", response_model=NotificationPreferenceResponse)
def save_notification_preferences(
    payload: NotificationPreferenceUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationPreferenceResponse:
    """Update notification preferences and quiet hours."""
    return update_preferences(db, current_user, payload)


@router.post("/push-subscription", response_model=NotificationPreferenceResponse)
def register_push_subscription(
    payload: PushSubscriptionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationPreferenceResponse:
    """Store Service Worker Web Push subscription info."""
    return save_push_subscription(db, current_user, payload)


@router.get("", response_model=NotificationListResponse)
def get_notifications(
    limit: int = Query(default=30, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationListResponse:
    """Retrieve user's notifications and unread count."""
    return list_notifications(db, current_user, limit=limit)


@router.post("/evaluate", response_model=list[NotificationResponse])
def trigger_reminder_evaluation(
    payload: NotificationEvaluateRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[NotificationResponse]:
    """Evaluate due reminders on demand (with optional simulated_local_time for testing)."""
    sim_time = payload.simulated_local_time if payload else None
    created = evaluate_user_reminders(db, current_user, simulated_local_time=sim_time)
    return [NotificationResponse.model_validate(item) for item in created]


@router.patch("/{notification_id}/read", response_model=NotificationResponse)
def read_single_notification(
    notification_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationResponse:
    """Mark a notification as read."""
    return mark_notification_read(db, current_user, notification_id)


@router.patch("/read-all")
def read_all_notifications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    """Mark all unread notifications as read."""
    count = mark_all_notifications_read(db, current_user)
    return {"marked_read": count}
