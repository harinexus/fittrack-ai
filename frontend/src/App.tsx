import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import { ProtectedRoute } from './components/layout/ProtectedRoute'
import { AuthProvider } from './context/AuthContext'
import { NotificationProvider } from './context/NotificationContext'
import { LoginPage } from './pages/LoginPage'
import { RegisterPage } from './pages/RegisterPage'

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
)
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })),
)
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
)
const WorkoutTrackerPage = lazy(() =>
  import('./pages/WorkoutTrackerPage').then((m) => ({
    default: m.WorkoutTrackerPage,
  })),
)
const FoodDiaryPage = lazy(() =>
  import('./pages/FoodDiaryPage').then((m) => ({ default: m.FoodDiaryPage })),
)
const DietPlannerPage = lazy(() =>
  import('./pages/DietPlannerPage').then((m) => ({ default: m.DietPlannerPage })),
)
const CalorieTrackerPage = lazy(() =>
  import('./pages/CalorieTrackerPage').then((m) => ({
    default: m.CalorieTrackerPage,
  })),
)
const WaterTrackerPage = lazy(() =>
  import('./pages/WaterTrackerPage').then((m) => ({ default: m.WaterTrackerPage })),
)
const FoodRecognitionPage = lazy(() =>
  import('./pages/FoodRecognitionPage').then((m) => ({
    default: m.FoodRecognitionPage,
  })),
)
const AssistantPage = lazy(() =>
  import('./pages/AssistantPage').then((m) => ({ default: m.AssistantPage })),
)
const ProgressReportsPage = lazy(() =>
  import('./pages/ProgressReportsPage').then((m) => ({
    default: m.ProgressReportsPage,
  })),
)

function RouteFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-sm">
        <div className="h-4 w-4 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
        <span className="text-sm font-medium text-slate-600">Loading module...</span>
      </div>
    </div>
  )
}

export function App() {
  return (
    <AuthProvider>
      <NotificationProvider>
        <BrowserRouter>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />

              <Route element={<ProtectedRoute />}>
                <Route element={<AppShell />}>
                  <Route path="/" element={<DashboardPage />} />
                  <Route path="/profile" element={<ProfilePage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/workout" element={<WorkoutTrackerPage />} />
                  <Route path="/food-diary" element={<FoodDiaryPage />} />
                  <Route path="/diet-planner" element={<DietPlannerPage />} />
                  <Route path="/calories" element={<CalorieTrackerPage />} />
                  <Route path="/water" element={<WaterTrackerPage />} />
                  <Route path="/food-recognition" element={<FoodRecognitionPage />} />
                  <Route path="/assistant" element={<AssistantPage />} />
                  <Route path="/reports" element={<ProgressReportsPage />} />
                </Route>
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </NotificationProvider>
    </AuthProvider>
  )
}

export default App
