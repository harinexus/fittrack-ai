# FitTrack AI — Intelligent Fitness, Nutrition and Lifestyle Management System

**Academic Title:** *An Intelligent Personal Fitness and Nutrition Management System Using Computer Vision and Machine Learning*

FitTrack AI is a full-stack, privacy-first web application combining on-device webcam exercise coaching (**MediaPipe Pose Landmarker** + regional-language voice coaching and hands-free voice commands) with an Indian/South Indian food diary, photo-assisted food recognition (**OpenCV + Gemini Vision**), allergy-validated AI diet planning (**Google Gen AI SDK**), calorie/macro/water tracking, smart **APScheduler** + Service Worker notifications, a grounded AI assistant, and **Pandas / Scikit-learn** workout–nutrition correlation analytics.

---

## Project Documentation (`docs/`)
* [Architecture, Data Flow, Use-Case & ER Diagrams](docs/ARCHITECTURE_AND_DIAGRAMS.md)
* [PostgreSQL Database Schema & REST API Reference](docs/DATABASE_AND_API_REFERENCE.md)
* [Testing & AI/ML Evaluation Methodology](docs/TESTING_AND_ML_EVALUATION.md)
* [Final-Year CSE Project Report Outline & Demo Guide](docs/PROJECT_REPORT_AND_DEMO_GUIDE.md)

---

## Implemented Modules (All 10 Phases Complete)
1. **Authentication & User Profiles:** Registration, JWT auth, Argon2id password hashing, age/height/weight/allergies/diet/language management, Mifflin-St Jeor safe goal calculation (`≥ 1200 kcal`), weight check-ins.
2. **Main Dashboard & 11-Route Navigation:** Live PostgreSQL summary, BMI classification, Recharts weight trend, real empty states.
3. **AI Webcam Workout Tracker:** On-device 33-landmark MediaPipe tracking (`Squats` & `Push-ups`), EMA smoothing, incomplete-rep rejection, posture form scoring, regional-language Web Speech voice coaching & voice commands (`en-IN`, `ta-IN`, `hi-IN`, `te-IN`, `kn-IN`, `ml-IN`), MET calorie calculation, and session/rep history.
4. **Food Diary & Indian/South Indian Catalog:** 35 seeded items (`Idli`, `Plain/Masala Dosa`, `Ven Pongal`, `Sambar`, `Curd Rice`, `Lemon Rice`, `Appam`, `Upma`, `Chapati`, `Parotta`, fruits, vegetables, snacks), custom foods, reference vs estimate labeling, and daily meal CRUD.
5. **AI Diet Planner:** Gemini (`google-genai`) structured meal planning strictly validated against user allergies, dietary rules, and PostgreSQL nutrition data, with deterministic fallback and meal replacement.
6. **Calorie & Water Trackers:** Separate tracking of food intake vs estimated workout burn, `calorie_logs` daily rollup, quick-add water presets, editable hydration goals, and Recharts multi-day charts.
7. **Smart Notifications:** APScheduler 15-minute reminder sweep, PostgreSQL `dedupe_key` anti-spam guard, quiet hours, Service Worker (`sw.js`), Browser Notifications, and In-App Notification Center.
8. **Food Image Recognition:** Photo upload & live camera snapshot, OpenCV image quality validation, Gemini Vision dish identification matched to DB items, honest unconfigured fallback, mandatory user confirmation & serving scaling, plus optional MobileNetV3 training script (`backend/ml/`).
9. **AI Assistant, Reports & Correlation:** Grounded conversational Q&A, DB-verified food replacement comparator, weekly summary snapshots (`weekly_reports`), and Pandas / Scikit-learn consistency & correlation analytics (`correlation != causation`).
10. **Final Testing, Security & Docs:** Cross-user ownership isolation tests, rate limiting, lazy route splitting, `pytest` backend suite, `vitest` frontend suite, and complete academic documentation.

---

## Installation & Run Guide

### 1. Database Setup (PostgreSQL)
Create two databases on your PostgreSQL server:
```sql
CREATE DATABASE fittrack_ai;
CREATE DATABASE fittrack_ai_test;
```
Copy `backend/.env.example` to `backend/.env` and configure `DATABASE_URL`, `TEST_DATABASE_URL`, `JWT_SECRET_KEY`, and optionally `GEMINI_API_KEY` + `GEMINI_MODEL`.

### 2. Backend Setup (FastAPI + `uv` + Python 3.12)
```powershell
cd backend
uv sync --extra dev --python 3.12
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```
* Swagger API Docs: `http://127.0.0.1:8000/docs`

### 3. Frontend Setup (React + TypeScript + Vite)
```powershell
cd frontend
npm install
npm run dev
```
* Application URL: `http://localhost:5173`

### 4. Automated Test Suites
```powershell
# Backend tests (24 tests)
cd backend
.\.venv\Scripts\pytest.exe -v

# Frontend tests & production typecheck/build (8 tests)
cd frontend
npm test
npm run build
```
