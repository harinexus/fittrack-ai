export type ActivityLevel =
  | 'sedentary'
  | 'light'
  | 'moderate'
  | 'active'
  | 'very_active'

export type DietaryPreference =
  | 'vegetarian'
  | 'eggetarian'
  | 'non_vegetarian'
  | 'vegan'

export type GoalType =
  | 'weight_loss'
  | 'muscle_gain'
  | 'weight_maintenance'
  | 'general_fitness'

export type GenderOption = 'male' | 'female' | 'other' | 'prefer_not_to_say'

export interface UserProfile {
  id: number
  name: string
  age: number | null
  gender: GenderOption | null
  height_cm: number | null
  weight_kg: number | null
  activity_level: ActivityLevel
  dietary_preference: DietaryPreference
  allergies: string[]
  preferred_language: string
  updated_at: string
}

export interface UserGoal {
  id: number
  goal_type: GoalType
  daily_calorie_target: number
  daily_protein_g: number
  daily_carbs_g: number
  daily_fat_g: number
  daily_water_ml: number
  target_workouts_per_week: number
  is_active: boolean
  created_at: string
}

export interface UserAccount {
  id: number
  email: string
  is_active: boolean
  created_at: string
  profile: UserProfile | null
  active_goal: UserGoal | null
}

export interface TokenResponse {
  access_token: string
  token_type: string
  user: UserAccount
}

export interface RegisterPayload {
  email: string
  password: string
  name: string
  age: number | null
  gender: GenderOption | null
  height_cm: number | null
  weight_kg: number | null
  fitness_goal: GoalType
  activity_level: ActivityLevel
  dietary_preference: DietaryPreference
  allergies: string[]
  preferred_language: string
}

export interface LoginPayload {
  email: string
  password: string
}

export interface ProfileUpdatePayload {
  name?: string
  age?: number | null
  gender?: GenderOption | null
  height_cm?: number | null
  weight_kg?: number | null
  activity_level?: ActivityLevel
  dietary_preference?: DietaryPreference
  allergies?: string[]
  preferred_language?: string
}

export interface GoalUpdatePayload {
  goal_type: GoalType
  daily_calorie_target: number
  daily_protein_g: number
  daily_carbs_g: number
  daily_fat_g: number
  daily_water_ml: number
  target_workouts_per_week: number
}

export interface SuggestedTargets {
  goal_type: GoalType
  daily_calorie_target: number
  daily_protein_g: number
  daily_carbs_g: number
  daily_fat_g: number
  daily_water_ml: number
  target_workouts_per_week: number
  used_defaults: boolean
  note: string
  applied_goal: UserGoal | null
}

export interface WeightLog {
  id: number
  weight_kg: number
  recorded_at: string
}

export const LANGUAGE_OPTIONS = [
  { value: 'en-IN', label: 'English (India)' },
  { value: 'ta-IN', label: 'Tamil (தமிழ்)' },
  { value: 'hi-IN', label: 'Hindi (हिन्दी)' },
  { value: 'te-IN', label: 'Telugu (తెలుగు)' },
  { value: 'kn-IN', label: 'Kannada (ಕನ್ನಡ)' },
  { value: 'ml-IN', label: 'Malayalam (മലയാളം)' },
] as const

export const GOAL_LABELS: Record<GoalType, string> = {
  weight_loss: 'Weight Loss',
  muscle_gain: 'Muscle Gain',
  weight_maintenance: 'Weight Maintenance',
  general_fitness: 'General Fitness',
}

export const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  sedentary: 'Sedentary (Desk / Minimal Exercise)',
  light: 'Light (1–3 days/week)',
  moderate: 'Moderate (3–5 days/week)',
  active: 'Active (6–7 days/week)',
  very_active: 'Very Active (Hard Training / Physical Job)',
}

export const DIET_LABELS: Record<DietaryPreference, string> = {
  vegetarian: 'Vegetarian',
  eggetarian: 'Eggetarian',
  non_vegetarian: 'Non-Vegetarian',
  vegan: 'Vegan',
}
