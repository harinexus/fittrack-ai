# FitTrack AI — Database Schema & API Reference

## 1. PostgreSQL Database Schema (14 Tables)

All migrations are managed via **Alembic** (`backend/alembic/versions/`).

| Table | Primary Key | Key Foreign Keys & Constraints | Purpose |
| :--- | :--- | :--- | :--- |
| `users` | `id` | `email` UNIQUE | User credentials (Argon2id hash) & account status. |
| `user_profiles` | `id` | `user_id` UNIQUE FK → `users.id` (CASCADE), `age`, `height_cm`, `weight_kg` CHECK ranges | Personal metrics, diet preference, `JSONB` allergies, preferred language. |
| `user_goals` | `id` | `user_id` FK → `users.id`, partial UNIQUE index `(user_id) WHERE is_active = true`, safe calorie floor `1200..6000` | Active and historical fitness, macro, and hydration targets. |
| `weight_logs` | `id` | `user_id` FK → `users.id`, index `(user_id, recorded_at)` | Time-series body weight check-ins. |
| `exercises` | `id` | `slug` UNIQUE | Expandable catalog (`squat` MET 5.0, `pushup` MET 3.8, thresholds). |
| `workout_sessions` | `id` | `user_id` FK → `users.id`, `exercise_id` FK → `exercises.id`, index `(user_id, started_at)` | Completed/paused sessions, duration, reps, form score, MET calories. |
| `exercise_records` | `id` | `session_id` FK → `workout_sessions.id` (CASCADE) | Per-rep min/max joint angles, score, and posture feedback code. |
| `food_items` | `id` | nullable `created_by_user_id` FK → `users.id` | 35+ seeded Indian/South Indian & general items + user custom foods, `dietary_tags`, `allergen_flags`, `source_type`. |
| `food_logs` | `id` | `user_id` FK → `users.id`, nullable `food_item_id` FK → `food_items.id` | Meal diary entries (`breakfast`, `lunch`, `dinner`, `snacks`) + `input_method`. |
| `diet_plans` | `id` | `user_id` FK → `users.id`, calorie check `1200..6000` | Personalized plan metadata, allergy snapshot, generation source. |
| `diet_plan_meals` | `id` | `diet_plan_id` FK → `diet_plans.id` (CASCADE), `food_item_id` FK → `food_items.id` | Individual DB-verified meal suggestions inside a diet plan. |
| `water_logs` | `id` | `user_id` FK → `users.id`, `amount_ml` CHECK `1..5000` | Timestamped hydration logs. |
| `calorie_logs` | `id` | `user_id` FK → `users.id`, UNIQUE `(user_id, log_date)` | Synchronized daily summary of intake, separate MET burn, macros, and water. |
| `notification_preferences` | `id` | `user_id` UNIQUE FK → `users.id` | Reminder toggles, schedules, quiet hours, timezone offset, push subscription. |
| `notifications` | `id` | `user_id` FK → `users.id`, UNIQUE `(user_id, dedupe_key)` | Deduplicated in-app and browser/push notifications. |
| `weekly_reports` | `id` | `user_id` FK → `users.id`, UNIQUE `(user_id, week_start_date)` | Persisted weekly workout/nutrition/correlation snapshots. |

---

## 2. REST API Endpoint Reference (`/api/v1`)

Interactive OpenAPI/Swagger documentation is available live at `http://127.0.0.1:8000/docs`.

### Health & Authentication
* `GET /api/v1/health` — Database connectivity check.
* `POST /api/v1/auth/register` — Register user, profile, initial calculated goal, and initial weight log (`201`).
* `POST /api/v1/auth/login` — Authenticate email/password and receive Bearer JWT (`200`).
* `GET /api/v1/auth/me` — Fetch authenticated user, profile, and active goal.
* `PUT /api/v1/auth/password` — Verify current password and update Argon2id hash.
* `POST /api/v1/auth/logout` — Acknowledge logout.

### Profile, Goals & Dashboard
* `GET /api/v1/profile`, `PUT /api/v1/profile` — View/update personal metrics, diet preference, allergies, and language.
* `GET /api/v1/profile/goals`, `PUT /api/v1/profile/goals` — View or update targets within safe bounds.
* `POST /api/v1/profile/goals/calculate` — Compute deterministic Mifflin-St Jeor targets.
* `GET /api/v1/profile/weight-logs`, `POST /api/v1/profile/weight-logs` — List and add weight check-ins.
* `GET /api/v1/dashboard/summary` — Real-time dashboard aggregation (BMI, today's intake, exercise burn, water, weight chart, recent items).

### AI Workout Tracker
* `GET /api/v1/exercises` — List active exercises (`squat`, `pushup`) with MET values and angle thresholds.
* `POST /api/v1/workouts/sessions` — Start a workout session.
* `PATCH /api/v1/workouts/sessions/{session_id}` — Pause, resume, complete, or cancel with per-rep records; server computes MET calories.
* `GET /api/v1/workouts/sessions`, `GET /api/v1/workouts/sessions/{session_id}` — Session history and per-rep telemetry.

### Food Catalog, Diary & Recognition
* `GET /api/v1/foods`, `POST /api/v1/foods` — Search food items (with optional allergy/diet filtering) and create custom items.
* `GET /api/v1/food-logs`, `POST /api/v1/food-logs`, `PUT /api/v1/food-logs/{id}`, `DELETE /api/v1/food-logs/{id}` — Full meal diary CRUD with deterministic macro scaling.
* `POST /api/v1/food-recognition/analyze` — Multipart image validation via OpenCV + Gemini Vision candidate identification + estimate disclaimer.

### AI Diet Planner, Calories & Water
* `POST /api/v1/diet-plans/generate` — Generate Gemini or fallback diet plan enforced against allergies and `food_items`.
* `GET /api/v1/diet-plans`, `GET /api/v1/diet-plans/{id}`, `POST /api/v1/diet-plans/{id}/save`, `POST /api/v1/diet-plans/{id}/replace-meal/{meal_id}` — View, save, and swap meals safely.
* `POST /api/v1/water`, `DELETE /api/v1/water/{id}`, `GET /api/v1/water/daily`, `GET /api/v1/water/history`, `PUT /api/v1/water/goal` — Water intake and goal management.
* `GET /api/v1/nutrition/daily`, `GET /api/v1/nutrition/range` — Daily energy balance (food intake separated from exercise burn) and multi-day trends.

### Smart Notifications, AI Assistant & Progress Reports
* `GET /api/v1/notifications/preferences`, `PUT /api/v1/notifications/preferences`, `POST /api/v1/notifications/push-subscription` — Manage reminder rules and push subscriptions.
* `GET /api/v1/notifications`, `POST /api/v1/notifications/evaluate`, `PATCH /api/v1/notifications/{id}/read`, `PATCH /api/v1/notifications/read-all` — Read, evaluate, and mark reminders read.
* `POST /api/v1/assistant/chat`, `POST /api/v1/assistant/food-alternatives` — Grounded Q&A and DB-verified food swap comparison.
* `GET /api/v1/reports/overview`, `GET /api/v1/reports/correlation`, `POST /api/v1/reports/weekly/generate`, `GET /api/v1/reports/weekly` — Multi-day charts, Pandas/Scikit-learn correlation analytics, and weekly snapshots.
