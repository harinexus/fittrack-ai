# FitTrack AI — Architecture, Data Flow, Use-Case & ER Diagrams

**Project Title:** FitTrack AI – Intelligent Fitness, Nutrition and Lifestyle Management System  
**Academic Title:** An Intelligent Personal Fitness and Nutrition Management System Using Computer Vision and Machine Learning

---

## 1. System Architecture Diagram

```mermaid
flowchart TB
    subgraph Client["React + TypeScript SPA (Browser)"]
        UI["11 Module Pages (Dashboard, Workout, Food, Diet, Reports, Assistant)"]
        MP["MediaPipe PoseLandmarker (Local WASM + Model)"]
        PE["Pose Engine (Angles, EMA, Rep State Machine, Form Score)"]
        VC["Web Speech API (Regional Voice Coaching + Voice Commands)"]
        SW["Service Worker (sw.js) + Browser Notifications"]
        MP --> PE --> VC
        PE --> UI
    end

    subgraph Backend["FastAPI Modular Backend (Python 3.12)"]
        API["REST API Routers (/api/v1) + JWT Auth + Rate Limiter + CORS"]
        S_AUTH["Auth & Profile / BMR-TDEE Service"]
        S_WORK["Workout Service (MET Calculator)"]
        S_FOOD["Food Catalog, Diary & OpenCV Recognition Service"]
        S_DIET["Diet Planner & Allergy/Diet Validation Gate"]
        S_TRACK["Calorie Rollup & Hydration Service"]
        S_NOTIF["APScheduler & Deduplicated Reminder Service"]
        S_ANALYTIC["Pandas / Scikit-learn Correlation & Report Service"]
        S_GEMINI["Gemini Gateway (google-genai SDK + Deterministic Fallbacks)"]

        API --> S_AUTH & S_WORK & S_FOOD & S_DIET & S_TRACK & S_NOTIF & S_ANALYTIC
        S_DIET --> S_FOOD & S_GEMINI
        S_FOOD --> S_GEMINI
        S_ANALYTIC --> S_GEMINI
        API --> S_GEMINI
    end

    subgraph External["Persistence & Generative AI"]
        PG[("PostgreSQL 18 (14 Relational Tables)")]
        GEM["Google Gemini API (Backend .env Key Only)"]
    end

    UI <-->|"HTTPS JSON / Multipart (Axios + Bearer JWT)"| API
    S_AUTH & S_WORK & S_FOOD & S_DIET & S_TRACK & S_NOTIF & S_ANALYTIC <--> PG
    S_GEMINI <-->|"Structured JSON / Vision / Chat"| GEM
    S_NOTIF -.->|"In-App Polling / Push"| SW
```

---

## 2. Data Flow Diagrams (DFD)

### DFD Level 0 (Context Diagram)
```mermaid
flowchart LR
    USER(["User (Webcam, Browser, Mic, Photos)"])
    SYS["FitTrack AI System (React + FastAPI + PostgreSQL)"]
    GEMINI(["Google Gemini API"])

    USER -->|"Credentials, Profile, Food Photos, Meals, Water, Voice/Pose"| SYS
    SYS -->|"Real-time Pose Feedback, Regional Voice, Charts, Diet Plans, Alerts"| USER
    SYS -->|"Sanitized Context, Safe Food IDs, Single Food Photo"| GEM
    GEMINI -->|"Structured JSON Picks, Vision Candidates, Grounded Explanations"| SYS
```

### DFD Level 1 (Core Module Data Flows)
```mermaid
flowchart TB
    U(["User"])
    P1["1.0 Auth & Profile"]
    P2["2.0 Local Pose & Voice Coach"]
    P3["3.0 Food Diary & Recognition"]
    P4["4.0 AI Diet & Assistant"]
    P5["5.0 Calorie, Water & Reports"]
    P6["6.0 APScheduler Reminders"]

    D1[("users / profiles / goals / weights")]
    D2[("exercises / workout_sessions / exercise_records")]
    D3[("food_items / food_logs")]
    D4[("diet_plans / water_logs / calorie_logs / weekly_reports")]
    D5[("notifications / preferences")]

    U --> P1 --> D1
    U -->|"Webcam (Local Only)"| P2 -->|"Session Summary + Reps"| D2
    U -->|"Search / Photo"| P3 <--> D3
    D1 & D3 --> P4 --> D4
    D1 & D2 & D3 & D4 --> P5 --> D4
    D1 & D2 & D3 & D4 --> P6 --> D5 --> U
```

---

## 3. Use-Case Diagram (Actor Flows)

```mermaid
flowchart LR
    User(["Authenticated User"])
    Scheduler(["APScheduler Background Job"])

    subgraph FitTrack["FitTrack AI Platform"]
        UC1["Register / Login / Manage Profile & Goals"]
        UC2["Perform Webcam Squats & Push-ups with Voice Coach/Commands"]
        UC3["Search Catalog & Log Breakfast/Lunch/Dinner/Snacks"]
        UC4["Upload/Capture Meal Photo & Confirm Nutrition"]
        UC5["Generate, Swap & Save Allergy-Safe Diet Plan"]
        UC6["Track Daily Calories, Macros & Water Intake"]
        UC7["Ask AI Fitness Assistant & Compare Food Swaps"]
        UC8["View Progress Reports & Correlation Insights"]
        UC9["Configure Schedules & Receive Smart Alerts"]
    end

    User --> UC1 & UC2 & UC3 & UC4 & UC5 & UC6 & UC7 & UC8 & UC9
    Scheduler --> UC9
```

---

## 4. Database Entity-Relationship (ER) Diagram

```mermaid
erDiagram
    USERS ||--|| USER_PROFILES : "has"
    USERS ||--o{ USER_GOALS : "sets"
    USERS ||--o{ WEIGHT_LOGS : "records"
    USERS ||--o{ WORKOUT_SESSIONS : "performs"
    EXERCISES ||--o{ WORKOUT_SESSIONS : "defines"
    WORKOUT_SESSIONS ||--o{ EXERCISE_RECORDS : "contains"
    USERS ||--o{ FOOD_ITEMS : "creates_custom"
    USERS ||--o{ FOOD_LOGS : "logs"
    FOOD_ITEMS ||--o{ FOOD_LOGS : "referenced_by"
    USERS ||--o{ DIET_PLANS : "generates"
    DIET_PLANS ||--o{ DIET_PLAN_MEALS : "includes"
    FOOD_ITEMS ||--o{ DIET_PLAN_MEALS : "uses"
    USERS ||--o{ WATER_LOGS : "logs"
    USERS ||--o{ CALORIE_LOGS : "summarizes"
    USERS ||--|| NOTIFICATION_PREFERENCES : "configures"
    USERS ||--o{ NOTIFICATIONS : "receives"
    USERS ||--o{ WEEKLY_REPORTS : "generates"
```
