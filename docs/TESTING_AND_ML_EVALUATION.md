# FitTrack AI — Testing & AI/ML Evaluation Methodology

## 1. Automated Tests Implemented

### Backend Test Suite (`backend/app/tests/`) — Run with `pytest -v`
* **`test_auth_and_profile.py`:** Health check, registration, duplicate email rejection (`409`), wrong password (`401`), JWT `/me` enforcement, password change, profile/allergy normalization, unsafe goal rejection (`422`), and weight log history.
* **`test_dashboard.py`:** Dashboard auth enforcement, WHO BMI computation, live weight trend updates, and module availability flags.
* **`test_workouts.py`:** 2D angle geometry & MET calorie formula (`MET × 3.5 × weight ÷ 200 × min`), Squat & Push-up rep counting, incomplete-rep rejection, forward torso lean / hip sag form penalties, low-visibility frame gating, session pause/resume/complete lifecycle, and Dashboard burn integration.
* **`test_food_diary.py`:** Seeded South Indian/Indian catalog coverage, search, allergy/diet filtering, deterministic serving scaling, custom food creation, edit rescaling, deletion, and historical date queries.
* **`test_diet_planner.py`:** Deterministic fallback allergy/calorie compliance, mocked Gemini safety gate stripping forbidden allergens/non-veg selections, invalid swap rejection (`400`), and plan saving.
* **`test_calorie_and_water.py`:** Water logging/deletion, remaining water calculation, goal updates, 7-day history, and strict separation of food intake vs exercise burn.
* **`test_notifications.py`:** Preferences CRUD, push subscription saving, quiet-hour suppression, deduplication across repeated ticks, missed workout + daily/weekly summaries, and read-all workflow.
* **`test_food_recognition.py`:** Empty/invalid MIME/corrupt file rejection, OpenCV image dimension/brightness/sharpness checks, honest unconfigured fallback, mocked Gemini Vision matching, and diary confirmation logging.
* **`test_assistant_and_reports.py`:** Grounded protein/workout chat responses, dairy-safe Parotta swap comparisons, sparse-data correlation safety (`< 5` days returns `None`), 6-day Pandas Pearson correlation & Scikit-learn `LinearRegression` weight slope, and weekly report persistence.
* **`test_security_and_integration.py`:** Cross-user ownership isolation across workouts, food logs, diet plans, water logs, and notifications (`404` for unauthorized user), plus sliding-window `429` rate limiting.

### Frontend Test Suite (`frontend/src/tests/`) — Run with `npm test`
* **`poseAndVoice.test.ts`:** TypeScript `SquatPoseEngine` incomplete-rep rejection & full-depth counting, `PushupPoseEngine` alignment checks, MET calorie estimation, regional voice cues (`en-IN`, `ta-IN`, `hi-IN`, `te-IN`, `kn-IN`, `ml-IN`), and multilingual voice command parsing (`Start`, `Pause`, `Resume`, `Finish`, `Squat`, `Push-up`).
* **`appIntegration.test.tsx`:** Auth form rendering, language selector options, and unauthenticated `ProtectedRoute` redirect.

---

## 2. AI & ML Component Evaluation Protocol (Academic Viva Guide)

No synthetic or fabricated model accuracies are claimed in FitTrack AI. Below is the documented evaluation methodology to benchmark components empirically during academic testing:

1. **Repetition Counting Error:**
   $$\text{MAE}_{\text{reps}} = \frac{1}{N}\sum_{i=1}^{N} |\hat{r}_i - r_i|$$
   Record $N$ controlled Squat and Push-up videos (including deliberate partial half-reps), compare predicted count $\hat{r}_i$ against ground-truth manual count $r_i$.
2. **Form Classification Precision, Recall, and F1:**
   Label frames/reps as `good_posture` vs `form_error` (`keep_back_straight`, `go_lower`, `maintain_alignment`) and compute Precision, Recall, and F1-score from the confusion matrix.
3. **Food Image Classification (Optional MobileNetV3 Experiment):**
   When training [`backend/ml/train_food_mobilenetv3.py`](../backend/ml/train_food_mobilenetv3.py) on a labeled `train/val/test` dataset, evaluate **Top-1 Accuracy**, **Precision**, **Recall**, and **Macro F1** via `sklearn.metrics.classification_report` on the held-out `test/` set.
4. **Nutritional Estimation Error:**
   Compare logged dish estimate $\hat{E}$ against weighed/reference laboratory or IFCT values $E_{\text{ref}}$:
   $$\text{MAPE} = \frac{|\hat{E} - E_{\text{ref}}|}{E_{\text{ref}}} \times 100\%$$
5. **Diet Recommendation Constraint Compliance:**
   $$\text{Compliance Rate} = \frac{\text{Plans with } 0 \text{ forbidden allergens or diet violations}}{\text{Total generated plans}} \times 100\%$$
   (Enforced deterministically at **100%** by `diet_service.py`'s backend validation gate.)
6. **Notification Delivery & Deduplication Rate:**
   Verify percentage of scheduled reminders inserted into `notifications` without violating `uq_notifications_user_dedupe`.
7. **API Response Latency:**
   Measure p50/p95 HTTP response times under FastAPI for deterministic endpoints vs Gemini-backed endpoints.

---

## 3. Feature Implementation Status

| Feature Area | Status | Notes |
| :--- | :--- | :--- |
| Auth, JWT, Argon2id, Profiles, Goals, Weight Logs | **Fully Implemented** | PostgreSQL + Alembic + Pytest |
| Main Dashboard & 11-Route Responsive Layout | **Fully Implemented** | Lazy route chunks + Recharts |
| AI Webcam Workout Tracker (Squats & Push-ups) | **Fully Implemented** | Local MediaPipe + Regional Voice Coach + Regional Voice Commands |
| Indian/South Indian Nutrition DB & Food Diary | **Fully Implemented** | 35 seeded items + custom foods + CRUD |
| AI Diet Planner (Gemini + DB Validation) | **Fully Implemented** | Hard allergy gate + deterministic fallback |
| Calorie, Macro & Water Tracker | **Fully Implemented** | Intake separated from MET burn + rollup table |
| Smart Notifications (APScheduler + SW + In-App) | **Fully Implemented** | Deduplicated alerts + quiet hours; Web Push uses VAPID if keys added |
| Food Image Recognition (OpenCV + Gemini Vision) | **Fully Implemented** | Honest manual fallback when `GEMINI_API_KEY` is blank |
| Custom MobileNetV3 Food CNN Training | **Optional Template** | Script in `backend/ml/`; requires user-supplied labeled image dataset |
| AI Assistant, Food Swaps, Reports & Correlation | **Fully Implemented** | Pandas/Scikit-learn analytics + grounded Q&A |
