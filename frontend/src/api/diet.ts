import { apiClient } from './client'
import type { DietPlan, RegionalFocus } from '../types/diet'

export async function generateDietPlan(payload: {
  regional_preference: RegionalFocus
  available_foods_note?: string
  save_immediately?: boolean
}): Promise<DietPlan> {
  const { data } = await apiClient.post<DietPlan>('/diet-plans/generate', payload, {
    timeout: 30000,
  })
  return data
}

export async function fetchDietPlans(limit = 15): Promise<DietPlan[]> {
  const { data } = await apiClient.get<DietPlan[]>('/diet-plans', {
    params: { limit },
  })
  return data
}

export async function saveDietPlan(planId: number): Promise<DietPlan> {
  const { data } = await apiClient.post<DietPlan>(`/diet-plans/${planId}/save`)
  return data
}

export async function replaceDietMeal(
  planId: number,
  mealId: number,
  reason?: string,
): Promise<DietPlan> {
  const { data } = await apiClient.post<DietPlan>(
    `/diet-plans/${planId}/replace-meal/${mealId}`,
    { reason: reason || null },
    { timeout: 30000 },
  )
  return data
}
