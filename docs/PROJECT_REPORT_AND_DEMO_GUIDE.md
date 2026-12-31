# FitTrack AI — Final-Year CSE Project Report Outline & Live Demo Guide

## 1. Academic Abstract (Ready for Project Report)
**FitTrack AI – Intelligent Fitness, Nutrition and Lifestyle Management System** is a full-stack, privacy-preserving web application built with React, TypeScript, FastAPI, PostgreSQL, MediaPipe, OpenCV, Pandas, Scikit-learn, and the Google Gen AI SDK (`google-genai`). To eliminate the cost of wearable sensors and protect user privacy, real-time human pose estimation runs directly in the browser using MediaPipe's 33-landmark `PoseLandmarker`. Geometric joint-angle calculations and state machines automatically count repetitions for squats and push-ups, reject incomplete movements, score form, and deliver spoken feedback and hands-free voice commands in English and Indian regional languages (`ta-IN`, `hi-IN`, `te-IN`, `kn-IN`, `ml-IN`). Beyond exercise coaching, FitTrack AI unifies an Indian and South Indian nutrition database, photo-assisted food logging, allergy-validated diet planning, hydration and energy balance tracking, APScheduler-driven reminders, and statistical workout–nutrition correlation analytics.

---

## 2. Suggested Project Report Chapters
1. **Introduction:** Problem statement (cost of fitness wearables, privacy concerns of cloud video upload, fragmented diet & workout apps), objectives, and scope.
2. **Literature Review & Existing Systems:** Comparison of hardware trackers vs vision-based home fitness apps and generic calorie counters vs regional Indian nutrition platforms.
3. **System Architecture & Technology Stack:** Client-side MediaPipe WASM/WebGL pipeline, FastAPI layered services, PostgreSQL relational schema, Gemini structured JSON validation.
4. **Methodology & Algorithms:**
   * 2D joint-angle vector equation ($\arccos\frac{\vec{BA}\cdot\vec{BC}}{\|\vec{BA}\|\|\vec{BC}\|}$) and Exponential Moving Average smoothing ($\alpha = 0.55$).
   * Finite state machines for Squats (`standing → descending → bottom → ascending`) and Push-ups (`up → descending → down → ascending`).
   * Mifflin–St Jeor BMR/TDEE equations with safe minimum calorie bounds (`≥ 1200 kcal` / `≥ 1500 kcal`).
   * MET energy expenditure equation ($\text{MET} \times 3.5 \times \text{weight}_{\text{kg}} \div 200 \times \text{minutes}$).
   * Allergy & dietary validation gate over LLM outputs (`google-genai`).
   * Pandas time-series aggregation and Scikit-learn `LinearRegression` trend slope + non-causal Pearson correlation.
5. **Implementation & Security:** JWT authentication, Argon2id hashing, cross-user ownership checks, API key isolation, sliding-window rate limits.
6. **Testing & Evaluation:** Backend `pytest` suite, frontend `vitest` suite, and empirical evaluation methodology.
7. **Conclusion & Future Enhancements.**

---

## 3. Live Project Demonstration Script (Step-by-Step)
1. **Register / Login:** Open `http://localhost:5173/register`, create a profile with age, weight, height, allergies (e.g., `peanuts, dairy`), and regional voice language (e.g., `Tamil` or `Hindi`).
2. **Dashboard Overview:** Point out real database-backed targets, computed BMI, weight trend chart, and clean empty states before logging.
3. **AI Webcam Workout Tracker (`/workout`):**
   * Explain the privacy banner (no video uploaded).
   * Click **Enable Camera**, select **Squats**, toggle **Coach Voice: On** and optionally **Voice Commands: Listening**.
   * Perform a partial half-squat (show it does *not* count and prompts *"Go a little lower"*) followed by full-depth squats (count increments + regional audio coaching).
   * Click **Finish & Save** and inspect **Repetition Breakdown** and updated **Dashboard** workout burn.
4. **Food Diary & Recognition (`/food-diary`, `/food-recognition`):**
   * Upload a meal photo on `/food-recognition`, inspect OpenCV image quality diagnostics, confirm a dish (e.g., *Idli* or *Masala Dosa*), scale serving quantity, and log to Breakfast.
   * View, edit, and filter items in `/food-diary`.
5. **AI Diet Planner (`/diet-planner`):**
   * Generate a South Indian plan and point out that foods matching saved allergies (e.g., *Curd Rice*, *Lemon Rice*) are automatically excluded. Swap a meal and save the plan.
6. **Calorie & Water Trackers (`/calories`, `/water`):**
   * Log water glasses on `/water`, then show on `/calories` how food intake and MET workout burn are tracked separately.
7. **Smart Notifications (`/settings` & Bell Drawer):**
   * Enable browser notifications, enter a demo test time (e.g., `13:15`) under **Evaluate Reminders Now**, and open the Bell drawer to show deduplicated alerts.
8. **AI Assistant & Progress Reports (`/assistant`, `/reports`):**
   * Ask *"How much protein have I consumed?"* and compare alternatives to *Parotta*.
   * Generate this week's report on `/reports` and highlight the non-causation disclaimer.

---

## 4. Future Enhancements
* Expand `exercises` catalog and browser pose engines to **Lunges**, **Jumping Jacks**, **Plank Hold**, and **Bicep Curls**.
* Train and benchmark the optional **MobileNetV3** classifier (`backend/ml/train_food_mobilenetv3.py`) on a curated South Indian dish image dataset.
* Add **VAPID Web Push keys** in production HTTPS deployment for background push delivery when browser tabs are closed.
* Export weekly reports as downloadable **PDF / CSV** summaries for coaches or personal archiving.
