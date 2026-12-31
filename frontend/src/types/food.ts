export type MealCategory = 'breakfast' | 'lunch' | 'dinner' | 'snacks'

export interface FoodItem {
  id: number
  name: string
  regional_category: string
  serving_unit: string
  serving_grams: number
  calories_per_serving: number
  protein_g: number
  carbs_g: number
  fat_g: number
  fiber_g: number
  dietary_tags: string[]
  allergen_flags: string[]
  source_type: string
  source_note: string
  is_custom: boolean
}

export interface FoodItemCreatePayload {
  name: string
  regional_category: string
  serving_unit: string
  serving_grams: number
  calories_per_serving: number
  protein_g: number
  carbs_g: number
  fat_g: number
  fiber_g?: number
  dietary_tags: string[]
  allergen_flags: string[]
  source_note?: string
}

export interface FoodLog {
  id: number
  food_item_id: number | null
  food_name: string
  meal_category: MealCategory
  serving_quantity: number
  serving_unit: string
  calories: number
  protein_g: number
  carbs_g: number
  fat_g: number
  input_method: string
  is_estimate: boolean
  notes: string | null
  logged_at: string
}

export interface FoodLogCreatePayload {
  food_item_id?: number | null
  food_name?: string
  meal_category: MealCategory
  serving_quantity: number
  serving_unit?: string
  calories?: number
  protein_g?: number
  carbs_g?: number
  fat_g?: number
  input_method?: 'manual' | 'image_assisted' | 'diet_plan'
  is_estimate?: boolean
  notes?: string | null
  logged_at?: string | null
}

export interface FoodLogUpdatePayload {
  meal_category?: MealCategory
  serving_quantity?: number
  food_name?: string
  serving_unit?: string
  calories?: number
  protein_g?: number
  carbs_g?: number
  fat_g?: number
  notes?: string | null
}

export interface DailyFoodDiary {
  summary_date: string
  total_calories: number
  total_protein_g: number
  total_carbs_g: number
  total_fat_g: number
  meal_calories: Record<MealCategory, number>
  entries: FoodLog[]
}

export const MEAL_LABELS: Record<MealCategory, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snacks: 'Snacks',
}
