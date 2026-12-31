import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Camera,
  CheckCheck,
  ClipboardList,
  Droplets,
  Flame,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  ScanSearch,
  Settings,
  UserCircle2,
  UtensilsCrossed,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useNotifications } from '../../context/NotificationContext'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  badge?: string
}

interface NavGroup {
  title: string
  items: NavItem[]
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Overview',
    items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    title: 'Training',
    items: [{ to: '/workout', label: 'Workout Tracker', icon: Camera }],
  },
  {
    title: 'Nutrition & Hydration',
    items: [
      { to: '/food-recognition', label: 'Food Recognition', icon: ScanSearch },
      { to: '/food-diary', label: 'Food Diary', icon: UtensilsCrossed },
      { to: '/diet-planner', label: 'Diet Planner', icon: ClipboardList },
      { to: '/calories', label: 'Calorie Tracker', icon: Flame },
      { to: '/water', label: 'Water Tracker', icon: Droplets },
    ],
  },
  {
    title: 'Insights',
    items: [
      { to: '/assistant', label: 'AI Assistant', icon: Bot },
      { to: '/reports', label: 'Progress Reports', icon: BarChart3 },
    ],
  },
  {
    title: 'Account',
    items: [
      { to: '/profile', label: 'Profile', icon: UserCircle2 },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
]

export function AppShell() {
  const { user, logout } = useAuth()
  const { items, unreadCount, markRead, markAllRead, evaluateNow } =
    useNotifications()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false)
  const [evaluating, setEvaluating] = useState(false)

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  const handleCheckReminders = async () => {
    setEvaluating(true)
    try {
      await evaluateNow()
    } finally {
      setEvaluating(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 lg:flex">
      {/* Mobile Header */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <Activity className="h-5 w-5" />
          </div>
          <span className="text-lg font-bold tracking-tight text-slate-900">
            FitTrack AI
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setNotifDrawerOpen((prev) => !prev)}
            aria-label="Open notifications"
            className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100"
          >
            <Bell className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                {unreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {/* Sidebar */}
      <aside
        className={`${
          mobileOpen ? 'block' : 'hidden'
        } w-full border-b border-slate-200 bg-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-72 lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-b-0`}
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="hidden items-center justify-between border-b border-slate-100 px-5 py-4 lg:flex">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
                <Activity className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-base font-bold tracking-tight text-slate-900">
                  FitTrack AI
                </h1>
                <p className="text-xs text-slate-500">
                  Fitness &amp; Nutrition Platform
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setNotifDrawerOpen((prev) => !prev)}
              aria-label="Open notifications"
              className="relative rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>

          <nav
            className="flex-1 space-y-5 overflow-y-auto px-3.5 py-4"
            aria-label="Main navigation"
          >
            {NAV_GROUPS.map((group) => (
              <div key={group.title}>
                <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {group.title}
                </p>
                <div className="space-y-0.5">
                  {group.items.map(({ to, label, icon: Icon, badge }) => (
                    <NavLink
                      key={to}
                      to={to}
                      end={to === '/'}
                      onClick={() => setMobileOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                          isActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        }`
                      }
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{label}</span>
                      </span>
                      {badge && (
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                          {badge}
                        </span>
                      )}
                    </NavLink>
                  ))}
                </div>
              </div>
            ))}
          </nav>
        </div>

        <div className="border-t border-slate-100 p-4">
          <div className="mb-3 px-1">
            <p className="truncate text-sm font-semibold text-slate-900">
              {user?.profile?.name ?? 'User'}
            </p>
            <p className="truncate text-xs text-slate-500">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* In-App Notification Drawer */}
      {notifDrawerOpen && (
        <div
          role="dialog"
          aria-label="In-app notification center"
          className="fixed top-14 right-4 z-40 w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-slate-200 bg-white p-4 shadow-xl lg:top-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Smart Reminders ({unreadCount} unread)
              </h2>
              <p className="text-[11px] text-slate-500">
                In-app alert center &amp; browser push mirror
              </p>
            </div>
            <button
              type="button"
              onClick={() => setNotifDrawerOpen(false)}
              aria-label="Close notifications"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={evaluating}
              onClick={() => void handleCheckReminders()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className="h-3 w-3" />
              {evaluating ? 'Checking...' : 'Check Now'}
            </button>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark All Read
              </button>
            )}
          </div>

          <div className="mt-3 max-h-80 space-y-2 overflow-y-auto pr-1">
            {items.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
                No notifications yet. Configure schedules in Settings or click
                &ldquo;Check Now&rdquo;.
              </p>
            ) : (
              items.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-xl border p-3 text-xs ${
                    item.is_read
                      ? 'border-slate-100 bg-slate-50 text-slate-600'
                      : 'border-emerald-200 bg-emerald-50/60 text-slate-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold">{item.title}</span>
                    {!item.is_read && (
                      <button
                        type="button"
                        onClick={() => void markRead(item.id)}
                        className="shrink-0 text-[11px] font-semibold text-emerald-700 hover:underline"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                  <p className="mt-1 leading-relaxed">{item.message}</p>
                  <p className="mt-1 text-[10px] text-slate-400">
                    {new Date(item.created_at).toLocaleString()} · {item.channel}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
