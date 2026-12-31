import { apiClient } from './client'
import type {
  NotificationItem,
  NotificationListResponse,
  NotificationPreferences,
} from '../types/notifications'

export async function fetchNotificationPreferences(): Promise<NotificationPreferences> {
  const { data } = await apiClient.get<NotificationPreferences>(
    '/notifications/preferences',
  )
  return data
}

export async function updateNotificationPreferences(
  payload: Partial<NotificationPreferences>,
): Promise<NotificationPreferences> {
  const { data } = await apiClient.put<NotificationPreferences>(
    '/notifications/preferences',
    payload,
  )
  return data
}

export async function savePushSubscription(payload: {
  endpoint: string
  keys: Record<string, string>
}): Promise<NotificationPreferences> {
  const { data } = await apiClient.post<NotificationPreferences>(
    '/notifications/push-subscription',
    payload,
  )
  return data
}

export async function fetchNotifications(
  limit = 30,
): Promise<NotificationListResponse> {
  const { data } = await apiClient.get<NotificationListResponse>('/notifications', {
    params: { limit },
  })
  return data
}

export async function evaluateRemindersNow(
  simulatedLocalTime?: string,
): Promise<NotificationItem[]> {
  const { data } = await apiClient.post<NotificationItem[]>(
    '/notifications/evaluate',
    simulatedLocalTime ? { simulated_local_time: simulatedLocalTime } : {},
  )
  return data
}

export async function markNotificationRead(
  notificationId: number,
): Promise<NotificationItem> {
  const { data } = await apiClient.patch<NotificationItem>(
    `/notifications/${notificationId}/read`,
  )
  return data
}

export async function markAllNotificationsRead(): Promise<number> {
  const { data } = await apiClient.patch<{ marked_read: number }>(
    '/notifications/read-all',
  )
  return data.marked_read
}
