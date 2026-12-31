export interface WaterLog {
  id: number
  amount_ml: number
  logged_at: string
}

export interface DailyWaterSummary {
  summary_date: string
  daily_water_goal_ml: number
  total_consumed_ml: number
  remaining_ml: number
  completion_percent: number
  entries: WaterLog[]
}

export interface WaterHistoryDay {
  log_date: string
  total_ml: number
  goal_ml: number
}

export interface DailyNutritionTracking {
  summary_date: string
  calorie_target: number
  calories_consumed: number
  remaining_calories: number
  exercise_calories_burned: number
  protein_target_g: number
  protein_consumed_g: number
  carbs_target_g: number
  carbs_consumed_g: number
  fat_target_g: number
  fat_consumed_g: number
  water_target_ml: number
  water_consumed_ml: number
  meal_breakdown: Record<string, number>
  energy_note: string
}

export interface NutritionRangePoint {
  log_date: string
  calorie_target: number
  calories_consumed: number
  exercise_calories_burned: number
  protein_g: number
  carbs_g: number
  fat_g: number
  water_ml: number
}
