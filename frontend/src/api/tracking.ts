import { apiClient } from './client'
import type {
  DailyNutritionTracking,
  DailyWaterSummary,
  NutritionRangePoint,
  WaterHistoryDay,
  WaterLog,
} from '../types/tracking'

export async function logWaterIntake(amountMl: number): Promise<WaterLog> {
  const { data } = await apiClient.post<WaterLog>('/water', {
    amount_ml: amountMl,
  })
  return data
}

export async function deleteWaterLog(entryId: number): Promise<void> {
  await apiClient.delete(`/water/${entryId}`)
}

export async function fetchDailyWater(
  targetDate?: string,
): Promise<DailyWaterSummary> {
  const { data } = await apiClient.get<DailyWaterSummary>('/water/daily', {
    params: targetDate ? { target_date: targetDate } : undefined,
  })
  return data
}

export async function fetchWaterHistory(days = 7): Promise<WaterHistoryDay[]> {
  const { data } = await apiClient.get<WaterHistoryDay[]>('/water/history', {
    params: { days },
  })
  return data
}

export async function updateWaterGoal(dailyWaterMl: number): Promise<number> {
  const { data } = await apiClient.put<{ daily_water_ml: number }>('/water/goal', {
    daily_water_ml: dailyWaterMl,
  })
  return data.daily_water_ml
}

export async function fetchDailyNutrition(
  targetDate?: string,
): Promise<DailyNutritionTracking> {
  const { data } = await apiClient.get<DailyNutritionTracking>('/nutrition/daily', {
    params: targetDate ? { target_date: targetDate } : undefined,
  })
  return data
}

export async function fetchNutritionRange(
  days = 7,
): Promise<NutritionRangePoint[]> {
  const { data } = await apiClient.get<NutritionRangePoint[]>('/nutrition/range', {
    params: { days },
  })
  return data
}
