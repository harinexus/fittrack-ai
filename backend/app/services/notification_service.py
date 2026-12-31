from datetime import UTC, datetime, time, timedelta

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.food import FoodLog
from app.models.notification import Notification, NotificationPreference
from app.models.tracking import WaterLog
from app.models.user import User
from app.models.workout import WorkoutSession
from app.schemas.notification import (
    NotificationListResponse,
    NotificationPreferenceResponse,
    NotificationPreferenceUpdate,
    NotificationResponse,
    PushSubscriptionRequest,
)
from app.services.auth_service import get_active_goal


def _hhmm_to_minutes(hhmm: str) -> int:
    parts = hhmm.split(":")
    return int(parts[0]) * 60 + int(parts[1])


def is_in_quiet_hours(local_minutes: int, start_hhmm: str, end_hhmm: str) -> bool:
    """Return True if local_minutes falls inside [quiet_start, quiet_end)."""
    start_min = _hhmm_to_minutes(start_hhmm)
    end_min = _hhmm_to_minutes(end_hhmm)
    if start_min == end_min:
        return False
    if start_min < end_min:
        return start_min <= local_minutes < end_min
    return local_minutes >= start_min or local_minutes < end_min


def get_or_create_preferences(db: Session, user: User) -> NotificationPreference:
    """Load or initialize default notification preferences for a user."""
    prefs = (
        db.query(NotificationPreference)
        .filter(NotificationPreference.user_id == user.id)
        .first()
    )
    if prefs is None:
        prefs = NotificationPreference(user_id=user.id)
        db.add(prefs)
        db.commit()
        db.refresh(prefs)
    return prefs


def _to_pref_response(prefs: NotificationPreference) -> NotificationPreferenceResponse:
    return NotificationPreferenceResponse(
        meal_reminders_enabled=prefs.meal_reminders_enabled,
        water_reminders_enabled=prefs.water_reminders_enabled,
        workout_reminders_enabled=prefs.workout_reminders_enabled,
        missed_workout_alerts_enabled=prefs.missed_workout_alerts_enabled,
        daily_summary_enabled=prefs.daily_summary_enabled,
        weekly_summary_enabled=prefs.weekly_summary_enabled,
        browser_notifications_enabled=prefs.browser_notifications_enabled,
        water_interval_minutes=prefs.water_interval_minutes,
        breakfast_time=prefs.breakfast_time,
        lunch_time=prefs.lunch_time,
        dinner_time=prefs.dinner_time,
        workout_time=prefs.workout_time,
        quiet_hours_start=prefs.quiet_hours_start,
        quiet_hours_end=prefs.quiet_hours_end,
        timezone_offset_minutes=prefs.timezone_offset_minutes,
        has_push_subscription=bool(prefs.push_subscription),
    )


def get_preferences_response(db: Session, user: User) -> NotificationPreferenceResponse:
    prefs = get_or_create_preferences(db, user)
    return _to_pref_response(prefs)


def update_preferences(
    db: Session,
    user: User,
    payload: NotificationPreferenceUpdate,
) -> NotificationPreferenceResponse:
    """Update notification preferences for the authenticated user."""
    prefs = get_or_create_preferences(db, user)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(prefs, field, value)
    db.add(prefs)
    db.commit()
    db.refresh(prefs)
    return _to_pref_response(prefs)


def save_push_subscription(
    db: Session,
    user: User,
    payload: PushSubscriptionRequest,
) -> NotificationPreferenceResponse:
    """Persist Web Push subscription metadata and enable browser notifications."""
    prefs = get_or_create_preferences(db, user)
    prefs.push_subscription = payload.model_dump()
    prefs.browser_notifications_enabled = True
    db.add(prefs)
    db.commit()
    db.refresh(prefs)
    return _to_pref_response(prefs)


def _create_deduped_notification(
    db: Session,
    *,
    user_id: int,
    notif_type: str,
    title: str,
    message: str,
    channel: str,
    dedupe_key: str,
    now_utc: datetime,
) -> Notification | None:
    existing = (
        db.query(Notification)
        .filter(Notification.user_id == user_id, Notification.dedupe_key == dedupe_key)
        .first()
    )
    if existing is not None:
        return None

    item = Notification(
        user_id=user_id,
        type=notif_type,
        title=title,
        message=message,
        channel=channel,
        dedupe_key=dedupe_key,
        is_read=False,
        scheduled_for=now_utc,
        delivered_at=now_utc,
    )
    try:
        with db.begin_nested():
            db.add(item)
            db.flush()
    except IntegrityError:
        return None
    return item


def evaluate_user_reminders(
    db: Session,
    user: User,
    *,
    simulated_local_time: str | None = None,
    now_utc: datetime | None = None,
) -> list[Notification]:
    """Evaluate all due reminders for one user while preventing duplicate alerts."""
    prefs = get_or_create_preferences(db, user)
    utc_now = now_utc or datetime.now(UTC)
    local_dt = utc_now + timedelta(minutes=prefs.timezone_offset_minutes)

    if simulated_local_time is not None:
        sim_h, sim_m = (int(p) for p in simulated_local_time.split(":"))
        local_dt = local_dt.replace(hour=sim_h, minute=sim_m, second=0, microsecond=0)

    local_minutes = local_dt.hour * 60 + local_dt.minute
    if is_in_quiet_hours(local_minutes, prefs.quiet_hours_start, prefs.quiet_hours_end):
        return []

    local_today = local_dt.date()
    today_iso = local_today.isoformat()
    today_start_utc = datetime.combine(local_today, time.min, tzinfo=UTC) - timedelta(
        minutes=prefs.timezone_offset_minutes
    )
    today_end_utc = today_start_utc + timedelta(days=1)

    channel = (
        "push"
        if prefs.push_subscription
        else ("browser" if prefs.browser_notifications_enabled else "in_app")
    )
    created: list[Notification] = []

    today_foods = (
        db.query(FoodLog)
        .filter(
            FoodLog.user_id == user.id,
            FoodLog.logged_at >= today_start_utc,
            FoodLog.logged_at < today_end_utc,
        )
        .all()
    )
    logged_categories = {f.meal_category for f in today_foods}

    # 1. Meal reminders (within 2h window after configured meal time)
    if prefs.meal_reminders_enabled:
        meal_schedule = [
            ("breakfast", prefs.breakfast_time, "Breakfast"),
            ("lunch", prefs.lunch_time, "Lunch"),
            ("dinner", prefs.dinner_time, "Dinner"),
        ]
        for slot, hhmm, label in meal_schedule:
            sched_min = _hhmm_to_minutes(hhmm)
            if sched_min <= local_minutes <= sched_min + 120 and slot not in logged_categories:
                notif = _create_deduped_notification(
                    db,
                    user_id=user.id,
                    notif_type="meal_reminder",
                    title=f"{label} Reminder",
                    message=f"Time for {label.lower()}! Log your meal in Food Diary to track daily macros.",
                    channel=channel,
                    dedupe_key=f"meal:{slot}:{today_iso}",
                    now_utc=utc_now,
                )
                if notif:
                    created.append(notif)

    # 2. Water reminders (interval bucket when below goal & no recent sip)
    active_goal = get_active_goal(user)
    water_goal = active_goal.daily_water_ml if active_goal else 2500
    today_waters = (
        db.query(WaterLog)
        .filter(
            WaterLog.user_id == user.id,
            WaterLog.logged_at >= today_start_utc,
            WaterLog.logged_at < today_end_utc,
        )
        .order_by(WaterLog.logged_at.desc())
        .all()
    )
    water_total = int(sum(w.amount_ml for w in today_waters))
    if prefs.water_reminders_enabled and water_total < water_goal:
        recent_cutoff = utc_now - timedelta(minutes=prefs.water_interval_minutes)
        had_recent_drink = any(w.logged_at >= recent_cutoff for w in today_waters)
        if not had_recent_drink:
            bucket = local_minutes // prefs.water_interval_minutes
            remaining_ml = max(0, water_goal - water_total)
            notif = _create_deduped_notification(
                db,
                user_id=user.id,
                notif_type="water_reminder",
                title="Hydration Check-In",
                message=f"You have {remaining_ml} ml remaining toward today's {water_goal} ml water goal.",
                channel=channel,
                dedupe_key=f"water:{today_iso}:{bucket}",
                now_utc=utc_now,
            )
            if notif:
                created.append(notif)

    # 3 & 4. Planned workout reminder & missed workout alert
    two_days_ago_utc = today_start_utc - timedelta(days=1)
    recent_workouts = (
        db.query(WorkoutSession)
        .filter(
            WorkoutSession.user_id == user.id,
            WorkoutSession.status == "completed",
            WorkoutSession.started_at >= two_days_ago_utc,
        )
        .all()
    )
    worked_out_today = any(w.started_at >= today_start_utc for w in recent_workouts)
    workout_min = _hhmm_to_minutes(prefs.workout_time)

    if prefs.workout_reminders_enabled and not worked_out_today:
        if workout_min - 15 <= local_minutes <= workout_min + 90:
            notif = _create_deduped_notification(
                db,
                user_id=user.id,
                notif_type="workout_reminder",
                title="Planned Workout Reminder",
                message="Ready for your Squats or Push-ups session? Launch AI Webcam Coach when set.",
                channel=channel,
                dedupe_key=f"workout_planned:{today_iso}",
                now_utc=utc_now,
            )
            if notif:
                created.append(notif)

    if prefs.missed_workout_alerts_enabled and not recent_workouts:
        if local_minutes >= workout_min + 120:
            notif = _create_deduped_notification(
                db,
                user_id=user.id,
                notif_type="missed_workout",
                title="Stay Consistent With Movement",
                message="No workouts recorded over the past two days. Even a short 5-minute set helps.",
                channel=channel,
                dedupe_key=f"workout_missed:{today_iso}",
                now_utc=utc_now,
            )
            if notif:
                created.append(notif)

    # 5. Daily progress update (evening summary after dinner_time + 30 min or 20:30)
    summary_trigger_min = max(1230, _hhmm_to_minutes(prefs.dinner_time) + 30)
    if prefs.daily_summary_enabled and local_minutes >= summary_trigger_min:
        cal_consumed = round(sum(f.calories for f in today_foods), 1)
        cal_target = active_goal.daily_calorie_target if active_goal else 2000
        notif = _create_deduped_notification(
            db,
            user_id=user.id,
            notif_type="daily_summary",
            title="Daily Progress Update",
            message=(
                f"Today: {cal_consumed}/{cal_target} kcal consumed, "
                f"{water_total}/{water_goal} ml water, "
                f"{'1+ workout completed' if worked_out_today else '0 workouts logged'}."
            ),
            channel=channel,
            dedupe_key=f"daily_summary:{today_iso}",
            now_utc=utc_now,
        )
        if notif:
            created.append(notif)

    # 6. Weekly progress summary (Sunday >= 19:00 local)
    if prefs.weekly_summary_enabled and local_dt.weekday() == 6 and local_minutes >= 1140:
        iso_year, iso_week, _ = local_today.isocalendar()
        week_start_utc = today_start_utc - timedelta(days=6)
        week_workouts = (
            db.query(WorkoutSession)
            .filter(
                WorkoutSession.user_id == user.id,
                WorkoutSession.status == "completed",
                WorkoutSession.started_at >= week_start_utc,
            )
            .count()
        )
        notif = _create_deduped_notification(
            db,
            user_id=user.id,
            notif_type="weekly_summary",
            title="Weekly Progress Summary",
            message=(
                f"Week {iso_week} recap: {week_workouts} completed workout(s). "
                "Open Dashboard & Reports to review your nutrition and fitness consistency."
            ),
            channel=channel,
            dedupe_key=f"weekly_summary:{iso_year}-W{iso_week:02d}",
            now_utc=utc_now,
        )
        if notif:
            created.append(notif)

    if created:
        db.commit()
        for item in created:
            db.refresh(item)
    return created


def list_notifications(
    db: Session,
    user: User,
    limit: int = 30,
) -> NotificationListResponse:
    """List user notifications newest first along with unread count."""
    items = (
        db.query(Notification)
        .filter(Notification.user_id == user.id)
        .order_by(Notification.created_at.desc())
        .limit(limit)
        .all()
    )
    unread_count = (
        db.query(Notification)
        .filter(Notification.user_id == user.id, Notification.is_read.is_(False))
        .count()
    )
    return NotificationListResponse(
        unread_count=unread_count,
        items=[NotificationResponse.model_validate(item) for item in items],
    )


def mark_notification_read(
    db: Session,
    user: User,
    notification_id: int,
) -> NotificationResponse:
    """Mark one notification as read."""
    item = (
        db.query(Notification)
        .filter(Notification.id == notification_id, Notification.user_id == user.id)
        .first()
    )
    if item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found.",
        )
    item.is_read = True
    db.add(item)
    db.commit()
    db.refresh(item)
    return NotificationResponse.model_validate(item)


def mark_all_notifications_read(db: Session, user: User) -> int:
    """Mark all unread notifications as read for the authenticated user."""
    updated = (
        db.query(Notification)
        .filter(Notification.user_id == user.id, Notification.is_read.is_(False))
        .update({Notification.is_read: True}, synchronize_session=False)
    )
    db.commit()
    return int(updated)
