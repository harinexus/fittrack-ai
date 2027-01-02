from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.routers import (
    assistant,
    auth,
    dashboard,
    diet,
    food,
    health,
    notifications,
    profile,
    recognition,
    reports,
    tracking,
    voice,
    workout,
)
from app.services.food_service import ensure_foods_seeded
from app.services.scheduler import start_notification_scheduler, stop_notification_scheduler
from app.services.workout_service import ensure_exercises_seeded

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Initialize reference catalogs and APScheduler reminder loop on startup."""
    db = SessionLocal()
    try:
        ensure_exercises_seeded(db)
        ensure_foods_seeded(db)
    finally:
        db.close()
    start_notification_scheduler()
    try:
        yield
    finally:
        stop_notification_scheduler()


app = FastAPI(
    title=settings.app_name,
    version="0.2.0",
    lifespan=lifespan,
    description=(
        "FitTrack AI backend API: Intelligent Fitness, Nutrition and Lifestyle Management System. "
        "Note: Calorie targets and fitness guidance are general wellness estimates, not medical advice."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=r"^https://([a-zA-Z0-9-]+\.)+(netlify\.app|pages\.dev|workers\.dev|trycloudflare\.com|onrender\.com)$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router, prefix=settings.api_v1_prefix)
app.include_router(auth.router, prefix=settings.api_v1_prefix)
app.include_router(profile.router, prefix=settings.api_v1_prefix)
app.include_router(dashboard.router, prefix=settings.api_v1_prefix)
app.include_router(workout.exercises_router, prefix=settings.api_v1_prefix)
app.include_router(workout.workouts_router, prefix=settings.api_v1_prefix)
app.include_router(food.foods_router, prefix=settings.api_v1_prefix)
app.include_router(food.food_logs_router, prefix=settings.api_v1_prefix)
app.include_router(diet.router, prefix=settings.api_v1_prefix)
app.include_router(tracking.water_router, prefix=settings.api_v1_prefix)
app.include_router(tracking.nutrition_router, prefix=settings.api_v1_prefix)
app.include_router(notifications.router, prefix=settings.api_v1_prefix)
app.include_router(recognition.router, prefix=settings.api_v1_prefix)
app.include_router(assistant.router, prefix=settings.api_v1_prefix)
app.include_router(reports.router, prefix=settings.api_v1_prefix)
app.include_router(voice.router, prefix=settings.api_v1_prefix)
