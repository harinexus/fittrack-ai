import type { MealCategory } from './food'

export type RegionalFocus = 'south_indian' | 'north_indian' | 'balanced_indian'

export interface DietPlanMeal {
  id: number
  meal_category: MealCategory
  food_item_id: number
  food_name: string
  serving_quantity: number
  serving_unit: string
  calories: number
  protein_g: number
  carbs_g: number
  fat_g: number
  is_estimate: boolean
}

export interface DietPlan {
  id: number
  title: string
  goal_type: string
  regional_preference: RegionalFocus
  daily_calorie_target: number
  dietary_preference: string
  allergies_snapshot: string[]
  generation_source: string
  rationale: string | null
  is_saved: boolean
  total_calories: number
  total_protein_g: number
  total_carbs_g: number
  total_fat_g: number
  disclaimer: string
  created_at: string
  meals: DietPlanMeal[]
}

export const REGIONAL_LABELS: Record<RegionalFocus, string> = {
  south_indian: 'South Indian Focus',
  north_indian: 'North Indian Focus',
  balanced_indian: 'Balanced Indian Mix',
}
