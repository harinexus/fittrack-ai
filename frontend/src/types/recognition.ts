import type { FoodItem } from './food'

export interface FoodRecognitionCandidate {
  predicted_name: string
  confidence_note: string
  matched_food: FoodItem | null
  match_score: number
}

export interface ImageQualityInfo {
  width: number
  height: number
  mean_brightness: number
  sharpness_score: number
  warnings: string[]
}

export interface FoodRecognitionResult {
  analysis_source: 'gemini_vision' | 'manual_selection_required'
  vision_available: boolean
  predicted_label: string | null
  message: string
  quality: ImageQualityInfo
  candidates: FoodRecognitionCandidate[]
  estimate_disclaimer: string
}
