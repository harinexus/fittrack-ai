import { apiClient } from './client'
import type {
  DailyFoodDiary,
  FoodItem,
  FoodItemCreatePayload,
  FoodLog,
  FoodLogCreatePayload,
  FoodLogUpdatePayload,
} from '../types/food'

export async function searchFoods(params: {
  q?: string
  category?: string
  respectProfileConstraints?: boolean
  limit?: number
}): Promise<FoodItem[]> {
  const { data } = await apiClient.get<FoodItem[]>('/foods', {
    params: {
      q: params.q ?? '',
      category: params.category && params.category !== 'all' ? params.category : undefined,
      respect_profile_constraints: params.respectProfileConstraints ?? false,
      limit: params.limit ?? 80,
    },
  })
  return data
}

export async function createCustomFood(
  payload: FoodItemCreatePayload,
): Promise<FoodItem> {
  const { data } = await apiClient.post<FoodItem>('/foods', payload)
  return data
}

export async function fetchDailyFoodDiary(logDate?: string): Promise<DailyFoodDiary> {
  const { data } = await apiClient.get<DailyFoodDiary>('/food-logs', {
    params: logDate ? { log_date: logDate } : undefined,
  })
  return data
}

export async function createFoodLog(payload: FoodLogCreatePayload): Promise<FoodLog> {
  const { data } = await apiClient.post<FoodLog>('/food-logs', payload)
  return data
}

export async function updateFoodLog(
  logId: number,
  payload: FoodLogUpdatePayload,
): Promise<FoodLog> {
  const { data } = await apiClient.put<FoodLog>(`/food-logs/${logId}`, payload)
  return data
}

export async function deleteFoodLog(logId: number): Promise<void> {
  await apiClient.delete(`/food-logs/${logId}`)
}
