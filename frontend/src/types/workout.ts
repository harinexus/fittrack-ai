export type ExerciseSlug = 'squat' | 'pushup' | string

export type SessionStatus = 'in_progress' | 'paused' | 'completed' | 'cancelled'

export interface Exercise {
  id: number
  slug: ExerciseSlug
  name: string
  category: string
  met_value: number
  primary_muscles: string[]
  angle_thresholds: Record<string, number>
  instructions: string
}

export interface ExerciseRecordInput {
  rep_number: number
  min_angle: number
  max_angle: number
  form_score: number
  feedback_code: string
  feedback_message: string
}

export interface ExerciseRecord extends ExerciseRecordInput {
  id: number
  recorded_at: string
}

export interface WorkoutSession {
  id: number
  user_id: number
  exercise_id: number
  exercise_slug: string
  exercise_name: string
  status: SessionStatus
  started_at: string
  ended_at: string | null
  duration_seconds: number
  total_reps: number
  avg_form_score: number
  estimated_calories: number
  notes: string | null
  calorie_note: string
}

export interface WorkoutSessionDetail extends WorkoutSession {
  records: ExerciseRecord[]
}
