import { apiClient } from './client'
import type {
  AssistantChatResponse,
  CorrelationAnalysis,
  FoodAlternativeResponse,
  ReportsOverview,
  WeeklyReport,
} from '../types/assistant_reports'

export async function sendAssistantChat(
  message: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
): Promise<AssistantChatResponse> {
  const { data } = await apiClient.post<AssistantChatResponse>(
    '/assistant/chat',
    {
      message,
      history,
    },
    { timeout: 30000 },
  )
  return data
}

export async function fetchFoodAlternatives(
  foodName: string,
  preferenceNote?: string,
): Promise<FoodAlternativeResponse> {
  const { data } = await apiClient.post<FoodAlternativeResponse>(
    '/assistant/food-alternatives',
    {
      food_name: foodName,
      preference_note: preferenceNote || null,
    },
    { timeout: 30000 },
  )
  return data
}

export async function fetchReportsOverview(days = 14): Promise<ReportsOverview> {
  const { data } = await apiClient.get<ReportsOverview>('/reports/overview', {
    params: { days },
  })
  return data
}

export async function fetchCorrelationAnalysis(
  days = 30,
): Promise<CorrelationAnalysis> {
  const { data } = await apiClient.get<CorrelationAnalysis>('/reports/correlation', {
    params: { days },
  })
  return data
}

export async function generateWeeklyReport(): Promise<WeeklyReport> {
  const { data } = await apiClient.post<WeeklyReport>('/reports/weekly/generate', undefined, {
    timeout: 30000,
  })
  return data
}

export async function fetchWeeklyReports(): Promise<WeeklyReport[]> {
  const { data } = await apiClient.get<WeeklyReport[]>('/reports/weekly')
  return data
}
