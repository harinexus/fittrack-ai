import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  evaluateRemindersNow,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../api/notifications'
import type { NotificationItem } from '../types/notifications'
import { useAuth } from './AuthContext'

interface NotificationContextValue {
  items: NotificationItem[]
  unreadCount: number
  refreshNotifications: () => Promise<void>
  markRead: (id: number) => Promise<void>
  markAllRead: () => Promise<void>
  evaluateNow: (simulatedLocalTime?: string) => Promise<NotificationItem[]>
  ensureServiceWorker: () => Promise<ServiceWorkerRegistration | null>
}

const NotificationContext = createContext<NotificationContextValue | undefined>(
  undefined,
)

async function dispatchBrowserAlert(item: NotificationItem): Promise<void> {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    return
  }
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js')
      if (reg) {
        await reg.showNotification(item.title, {
          body: item.message,
          tag: item.dedupe_key,
        })
        return
      }
    }
    new Notification(item.title, { body: item.message, tag: item.dedupe_key })
  } catch {
    // Graceful fallback to in-app notification center
  }
}

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth()
  const [items, setItems] = useState<NotificationItem[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const seenIdsRef = useRef<Set<number>>(new Set())
  const initializedRef = useRef(false)

  const refreshNotifications = useCallback(async () => {
    if (!isAuthenticated) {
      setItems([])
      setUnreadCount(0)
      seenIdsRef.current.clear()
      initializedRef.current = false
      return
    }
    try {
      const data = await fetchNotifications(30)
      setItems(data.items)
      setUnreadCount(data.unread_count)

      if (!initializedRef.current) {
        data.items.forEach((n) => seenIdsRef.current.add(n.id))
        initializedRef.current = true
      } else {
        for (const n of data.items) {
          if (!n.is_read && !seenIdsRef.current.has(n.id)) {
            seenIdsRef.current.add(n.id)
            void dispatchBrowserAlert(n)
          }
        }
      }
    } catch {
      // Non-blocking background sync
    }
  }, [isAuthenticated])

  useEffect(() => {
    void refreshNotifications()
    if (!isAuthenticated) return
    const timer = window.setInterval(() => {
      void refreshNotifications()
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [isAuthenticated, refreshNotifications])

  const markRead = useCallback(
    async (id: number) => {
      await markNotificationRead(id)
      await refreshNotifications()
    },
    [refreshNotifications],
  )

  const markAllRead = useCallback(async () => {
    await markAllNotificationsRead()
    await refreshNotifications()
  }, [refreshNotifications])

  const evaluateNow = useCallback(
    async (simulatedLocalTime?: string) => {
      const created = await evaluateRemindersNow(simulatedLocalTime)
      for (const n of created) {
        seenIdsRef.current.add(n.id)
        void dispatchBrowserAlert(n)
      }
      await refreshNotifications()
      return created
    },
    [refreshNotifications],
  )

  const ensureServiceWorker = useCallback(async () => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return null
    }
    try {
      return await navigator.serviceWorker.register('/sw.js')
    } catch {
      return null
    }
  }, [])

  return (
    <NotificationContext.Provider
      value={{
        items,
        unreadCount,
        refreshNotifications,
        markRead,
        markAllRead,
        evaluateNow,
        ensureServiceWorker,
      }}
    >
      {children}
    </NotificationContext.Provider>
  )
}

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext)
  if (!ctx) {
    throw new Error('useNotifications must be used inside NotificationProvider')
  }
  return ctx
}
