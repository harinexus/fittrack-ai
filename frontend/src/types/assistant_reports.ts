import type { FoodItem } from './food'

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  source?: string
  referenced_data_note?: string
}

export interface AssistantChatResponse {
  reply: string
  source: string
  referenced_data_note: string
  disclaimer: string
}

export interface FoodAlternativeComparison {
  alternative: FoodItem
  calorie_difference: number
  protein_difference_g: number
  comparison_summary: string
}

export interface FoodAlternativeResponse {
  original_food: FoodItem
  alternatives: FoodAlternativeComparison[]
  explanation: string
  source: string
  disclaimer: string
}

export interface DailyReportPoint {
  log_date: string
  calories_consumed: number
  calorie_target: number
  exercise_calories_burned: number
  workout_minutes: number
  workouts_count: number
  total_reps: number
  protein_g: number
  carbs_g: number
  fat_g: number
  water_ml: number
}

export interface CorrelationInsight {
  metric_pair: string
  correlation_r: number | null
  sample_days: number
  observation: string
}

export interface CorrelationAnalysis {
  window_days: number
  logged_food_days: number
  workout_days: number
  water_days: number
  workout_consistency_percent: number
  protein_adherence_percent: number | null
  calorie_adherence_percent: number | null
  hydration_adherence_percent: number
  weight_change_kg: number | null
  weight_trend_slope_kg_per_checkin: number | null
  insights: CorrelationInsight[]
  suggestions: string[]
  causation_disclaimer: string
}

export interface ReportsOverview {
  window_days: number
  total_workouts: number
  total_reps: number
  total_workout_minutes: number
  avg_form_score: number | null
  avg_daily_calories: number
  avg_daily_protein_g: number
  avg_daily_water_ml: number
  daily_series: DailyReportPoint[]
  correlation: CorrelationAnalysis
}

export interface WeeklyReport {
  id: number
  week_start_date: string
  week_end_date: string
  workouts_completed: number
  total_reps: number
  total_workout_minutes: number
  avg_calories_consumed: number
  avg_protein_g: number
  avg_water_ml: number
  summary_text: string
  generation_source: string
  updated_at: string
}
