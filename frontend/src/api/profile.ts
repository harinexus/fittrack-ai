import { apiClient } from './client'
import type {
  GoalType,
  GoalUpdatePayload,
  SuggestedTargets,
  UserGoal,
  UserProfile,
  ProfileUpdatePayload,
  WeightLog,
} from '../types/auth'

export async function updateUserProfile(
  payload: ProfileUpdatePayload,
): Promise<UserProfile> {
  const { data } = await apiClient.put<UserProfile>('/profile', payload)
  return data
}

export async function updateActiveGoal(payload: GoalUpdatePayload): Promise<UserGoal> {
  const { data } = await apiClient.put<UserGoal>('/profile/goals', payload)
  return data
}

export async function calculateRecommendedGoal(
  goalType: GoalType,
  targetWorkoutsPerWeek: number,
  applyImmediately = false,
): Promise<SuggestedTargets> {
  const { data } = await apiClient.post<SuggestedTargets>('/profile/goals/calculate', {
    goal_type: goalType,
    target_workouts_per_week: targetWorkoutsPerWeek,
    apply_immediately: applyImmediately,
  })
  return data
}

export async function fetchWeightLogs(limit = 30): Promise<WeightLog[]> {
  const { data } = await apiClient.get<WeightLog[]>('/profile/weight-logs', {
    params: { limit },
  })
  return data
}

export async function createWeightLog(weightKg: number): Promise<WeightLog> {
  const { data } = await apiClient.post<WeightLog>('/profile/weight-logs', {
    weight_kg: weightKg,
  })
  return data
}
