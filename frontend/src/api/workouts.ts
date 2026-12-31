import { apiClient } from './client'
import type {
  Exercise,
  ExerciseRecordInput,
  SessionStatus,
  WorkoutSession,
  WorkoutSessionDetail,
} from '../types/workout'

export async function fetchExercises(): Promise<Exercise[]> {
  const { data } = await apiClient.get<Exercise[]>('/exercises')
  return data
}

export async function startWorkoutSession(
  exerciseSlug: string,
  notes?: string,
): Promise<WorkoutSession> {
  const { data } = await apiClient.post<WorkoutSession>('/workouts/sessions', {
    exercise_slug: exerciseSlug,
    notes: notes || null,
  })
  return data
}

export async function updateWorkoutSession(
  sessionId: number,
  payload: {
    status: SessionStatus
    duration_seconds: number
    total_reps: number
    avg_form_score: number
    notes?: string | null
    records: ExerciseRecordInput[]
  },
): Promise<WorkoutSessionDetail> {
  const { data } = await apiClient.patch<WorkoutSessionDetail>(
    `/workouts/sessions/${sessionId}`,
    payload,
  )
  return data
}

export async function fetchWorkoutSessions(limit = 20): Promise<WorkoutSession[]> {
  const { data } = await apiClient.get<WorkoutSession[]>('/workouts/sessions', {
    params: { limit },
  })
  return data
}

export async function fetchWorkoutSessionDetail(
  sessionId: number,
): Promise<WorkoutSessionDetail> {
  const { data } = await apiClient.get<WorkoutSessionDetail>(
    `/workouts/sessions/${sessionId}`,
  )
  return data
}

export async function fetchRegionalTtsAudio(
  text: string,
  languageCode: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const { data } = await apiClient.post<Blob>(
    '/voice/tts',
    { text, language_code: languageCode },
    { responseType: 'blob', signal },
  )
  return data
}
