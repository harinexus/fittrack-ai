import type { UserGoal, UserProfile, WeightLog } from './auth'

export interface BmiSummary {
  bmi: number | null
  category: string | null
}

export interface DailyNutritionSnapshot {
  summary_date: string
  calorie_target: number
  calories_consumed: number
  exercise_calories_burned: number
  remaining_calories: number
  protein_target_g: number
  protein_consumed_g: number
  carbs_target_g: number
  carbs_consumed_g: number
  fat_target_g: number
  fat_consumed_g: number
  water_target_ml: number
  water_consumed_ml: number
}

export interface WeeklyActivitySnapshot {
  target_workouts_per_week: number
  workouts_completed: number
  total_reps: number
  total_workout_minutes: number
}

export interface ModuleAvailability {
  auth_and_profile: boolean
  dashboard: boolean
  workout_tracker: boolean
  food_diary: boolean
  diet_planner: boolean
  calorie_and_water_tracker: boolean
  notifications: boolean
  food_recognition: boolean
  ai_assistant_and_reports: boolean
}

export interface RecentWorkoutItem {
  id: number
  exercise_slug: string
  exercise_name: string
  started_at: string
  duration_seconds: number
  total_reps: number
  avg_form_score: number
  estimated_calories: number
}

export interface RecentFoodLogItem {
  id: number
  food_name: string
  meal_category: string
  serving_quantity: number
  serving_unit: string
  calories: number
  protein_g: number
  logged_at: string
}

export interface DashboardSummary {
  generated_at: string
  user_email: string
  profile: UserProfile
  active_goal: UserGoal | null
  bmi_summary: BmiSummary
  daily_nutrition: DailyNutritionSnapshot
  weekly_activity: WeeklyActivitySnapshot
  weight_history: WeightLog[]
  recent_workouts: RecentWorkoutItem[]
  recent_food_logs: RecentFoodLogItem[]
  modules: ModuleAvailability
  disclaimer: string
}
