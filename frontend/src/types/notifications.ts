export interface NotificationPreferences {
  meal_reminders_enabled: boolean
  water_reminders_enabled: boolean
  workout_reminders_enabled: boolean
  missed_workout_alerts_enabled: boolean
  daily_summary_enabled: boolean
  weekly_summary_enabled: boolean
  browser_notifications_enabled: boolean
  water_interval_minutes: number
  breakfast_time: string
  lunch_time: string
  dinner_time: string
  workout_time: string
  quiet_hours_start: string
  quiet_hours_end: string
  timezone_offset_minutes: number
  has_push_subscription: boolean
}

export interface NotificationItem {
  id: number
  type: string
  title: string
  message: string
  channel: string
  dedupe_key: string
  is_read: boolean
  scheduled_for: string
  delivered_at: string | null
  created_at: string
}

export interface NotificationListResponse {
  unread_count: number
  items: NotificationItem[]
}
