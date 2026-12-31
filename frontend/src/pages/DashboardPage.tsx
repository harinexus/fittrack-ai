import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock3,
  Droplets,
  Dumbbell,
  Flame,
  RefreshCw,
  Scale,
  Target,
  UtensilsCrossed,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { getApiErrorMessage } from '../api/client'
import { fetchDashboardSummary } from '../api/dashboard'
import { createWeightLog } from '../api/profile'
import { Alert } from '../components/common/Alert'
import { useAuth } from '../context/AuthContext'
import {
  ACTIVITY_LABELS,
  DIET_LABELS,
  GOAL_LABELS,
  LANGUAGE_OPTIONS,
} from '../types/auth'
import type { DashboardSummary } from '../types/dashboard'

function ProgressBar({
  value,
  max,
  colorClass,
}: {
  value: number
  max: number
  colorClass: string
}) {
  const safeMax = max > 0 ? max : 1
  const pct = Math.min(100, Math.max(0, Math.round((value / safeMax) * 100)))
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
      <div
        className={`h-full rounded-full transition-all ${colorClass}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}

export function DashboardPage() {
  const { refreshUser } = useAuth()
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [quickWeight, setQuickWeight] = useState('')
  const [weightSaving, setWeightSaving] = useState(false)
  const [weightMessage, setWeightMessage] = useState<string | null>(null)

  const loadDashboard = useCallback(async () => {
    setError(null)
    try {
      const data = await fetchDashboardSummary()
      setSummary(data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load dashboard summary.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadDashboard()
  }, [loadDashboard])

  const handleQuickWeightSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!quickWeight) return
    setWeightSaving(true)
    setWeightMessage(null)
    setError(null)
    try {
      await createWeightLog(Number(quickWeight))
      setQuickWeight('')
      await Promise.all([loadDashboard(), refreshUser()])
      setWeightMessage('Weight check-in saved to PostgreSQL.')
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to save weight check-in.'))
    } finally {
      setWeightSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-6 py-4 shadow-sm">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
          <span className="text-sm font-medium text-slate-700">
            Loading live dashboard records...
          </span>
        </div>
      </div>
    )
  }

  if (!summary) {
    return (
      <div className="space-y-4">
        <Alert
          variant="error"
          message={error ?? 'Dashboard data could not be loaded.'}
        />
        <button
          type="button"
          onClick={() => {
            setLoading(true)
            void loadDashboard()
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          <RefreshCw className="h-4 w-4" />
          Retry
        </button>
      </div>
    )
  }

  const { profile, active_goal: goal, bmi_summary: bmi, daily_nutrition: nutrition } =
    summary

  const languageLabel =
    LANGUAGE_OPTIONS.find((item) => item.value === profile.preferred_language)?.label ??
    profile.preferred_language

  const chartData = summary.weight_history.map((item) => ({
    label: new Date(item.recorded_at).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    }),
    weight: item.weight_kg,
  }))

  const moduleList = [
    { name: 'Auth & User Profiles', phase: 'Phase 1', ready: summary.modules.auth_and_profile },
    { name: 'Main Dashboard & Navigation', phase: 'Phase 2', ready: summary.modules.dashboard },
    { name: 'AI Webcam Workout Tracker', phase: 'Phase 3', ready: summary.modules.workout_tracker },
    { name: 'Food Diary & Nutrition DB', phase: 'Phase 4', ready: summary.modules.food_diary },
    { name: 'AI Diet Planner', phase: 'Phase 5', ready: summary.modules.diet_planner },
    { name: 'Calorie & Water Tracker', phase: 'Phase 6', ready: summary.modules.calorie_and_water_tracker },
    { name: 'Smart Notifications', phase: 'Phase 7', ready: summary.modules.notifications },
    { name: 'Food Image Recognition', phase: 'Phase 8', ready: summary.modules.food_recognition },
    { name: 'AI Assistant & Correlation Reports', phase: 'Phase 9', ready: summary.modules.ai_assistant_and_reports },
  ]

  return (
    <div className="space-y-6">
      {error && <Alert variant="error" message={error} />}
      {weightMessage && <Alert variant="success" message={weightMessage} />}

      {/* Welcome Header */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:flex-row md:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Hello, {profile.name}
            </h1>
            {goal && (
              <span className="rounded-full bg-emerald-50 px-3 py-0.5 text-xs font-semibold text-emerald-700">
                {GOAL_LABELS[goal.goal_type]}
              </span>
            )}
          </div>
          <p className="mt-1.5 text-sm text-slate-500">
            {DIET_LABELS[profile.dietary_preference]} · {ACTIVITY_LABELS[profile.activity_level]} · Coach Voice: {languageLabel}
          </p>
          {profile.allergies.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-slate-500">Allergies:</span>
              {profile.allergies.map((allergy) => (
                <span
                  key={allergy}
                  className="rounded-md bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700"
                >
                  {allergy}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
          <Link
            to="/profile"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Manage Profile & Goals
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* Primary KPI Cards */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Calories */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wide">
              Daily Calories
            </span>
            <Flame className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">
            {nutrition.calories_consumed}{' '}
            <span className="text-sm font-medium text-slate-400">
              / {nutrition.calorie_target} kcal
            </span>
          </p>
          <div className="mt-3">
            <ProgressBar
              value={nutrition.calories_consumed}
              max={nutrition.calorie_target}
              colorClass="bg-emerald-500"
            />
          </div>
          <p className="mt-2.5 text-xs text-slate-500">
            Remaining: {nutrition.remaining_calories} kcal · Exercise burn:{' '}
            {nutrition.exercise_calories_burned} kcal (tracked separately)
          </p>
        </div>

        {/* Macros */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wide">
              Macronutrients
            </span>
            <Target className="h-4 w-4 text-teal-600" />
          </div>
          <div className="mt-3 space-y-2.5 text-xs">
            <div>
              <div className="mb-1 flex justify-between font-medium text-slate-700">
                <span>Protein</span>
                <span>
                  {nutrition.protein_consumed_g} / {nutrition.protein_target_g} g
                </span>
              </div>
              <ProgressBar
                value={nutrition.protein_consumed_g}
                max={nutrition.protein_target_g}
                colorClass="bg-teal-500"
              />
            </div>
            <div>
              <div className="mb-1 flex justify-between font-medium text-slate-700">
                <span>Carbs</span>
                <span>
                  {nutrition.carbs_consumed_g} / {nutrition.carbs_target_g} g
                </span>
              </div>
              <ProgressBar
                value={nutrition.carbs_consumed_g}
                max={nutrition.carbs_target_g}
                colorClass="bg-amber-500"
              />
            </div>
            <div>
              <div className="mb-1 flex justify-between font-medium text-slate-700">
                <span>Fat</span>
                <span>
                  {nutrition.fat_consumed_g} / {nutrition.fat_target_g} g
                </span>
              </div>
              <ProgressBar
                value={nutrition.fat_consumed_g}
                max={nutrition.fat_target_g}
                colorClass="bg-indigo-500"
              />
            </div>
          </div>
        </div>

        {/* Water & Weekly Workouts */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wide">
              Hydration & Weekly Target
            </span>
            <Droplets className="h-4 w-4 text-sky-600" />
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">
            {nutrition.water_consumed_ml}{' '}
            <span className="text-sm font-medium text-slate-400">
              / {nutrition.water_target_ml} ml
            </span>
          </p>
          <div className="mt-3">
            <ProgressBar
              value={nutrition.water_consumed_ml}
              max={nutrition.water_target_ml}
              colorClass="bg-sky-500"
            />
          </div>
          <p className="mt-2.5 text-xs text-slate-500">
            Weekly workouts: {summary.weekly_activity.workouts_completed} /{' '}
            {summary.weekly_activity.target_workouts_per_week} sessions
          </p>
        </div>

        {/* Body Metrics & BMI */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wide">
              Body Metrics & BMI
            </span>
            <Scale className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">
            {profile.weight_kg ? `${profile.weight_kg} kg` : 'Not set'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Height: {profile.height_cm ? `${profile.height_cm} cm` : 'Not set'}
          </p>
          <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs">
            {bmi.bmi !== null ? (
              <span className="font-medium text-slate-700">
                BMI: <strong>{bmi.bmi}</strong> ({bmi.category})
              </span>
            ) : (
              <Link to="/profile" className="font-medium text-emerald-700 hover:underline">
                Add height & weight in Profile to compute BMI
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Weight History Chart + Module Implementation Status */}
      <section className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Body Weight History
              </h2>
              <p className="text-xs text-slate-500">
                Plotted from verified PostgreSQL weight check-ins
              </p>
            </div>

            <form
              onSubmit={(e) => void handleQuickWeightSubmit(e)}
              className="flex items-center gap-2"
            >
              <input
                type="number"
                step="0.1"
                min={25}
                max={350}
                required
                value={quickWeight}
                onChange={(e) => setQuickWeight(e.target.value)}
                placeholder="kg"
                aria-label="New weight check-in in kg"
                className="w-24 rounded-xl border border-slate-300 px-3 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={weightSaving}
                className="rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {weightSaving ? 'Saving...' : 'Log Weight'}
              </button>
            </form>
          </div>

          {chartData.length === 0 ? (
            <div className="mt-6 flex h-56 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
              <Scale className="h-8 w-8 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-700">
                No weight check-ins recorded yet
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Enter your weight above to start tracking real progress over time.
              </p>
            </div>
          ) : (
            <div className="mt-4">
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={chartData}
                    margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="weightFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="label" stroke="#64748b" fontSize={12} />
                    <YAxis
                      stroke="#64748b"
                      fontSize={12}
                      domain={['dataMin - 2', 'dataMax + 2']}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: 'none',
                        borderRadius: '0.75rem',
                        color: '#fff',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="weight"
                      name="Weight (kg)"
                      stroke="#059669"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#weightFill)"
                      dot={{ r: 4, fill: '#059669' }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              {chartData.length === 1 && (
                <p className="mt-2 text-xs text-slate-500">
                  1 check-in recorded ({chartData[0].weight} kg). Log another check-in
                  to visualize trend changes.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Module Readiness Panel */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-emerald-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Platform Build Status
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Implemented modules vs upcoming phases
          </p>
          <ul className="mt-4 space-y-2.5">
            {moduleList.map((mod) => (
              <li
                key={mod.name}
                className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
              >
                <span className="font-medium text-slate-700">{mod.name}</span>
                {mod.ready ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                    <CheckCircle2 className="h-3 w-3" />
                    Live
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2 py-0.5 font-medium text-slate-600">
                    <Clock3 className="h-3 w-3" />
                    {mod.phase}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Recent Activity */}
      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Dumbbell className="h-5 w-5 text-emerald-600" />
              <h3 className="text-sm font-semibold text-slate-900">
                Recent Workout Sessions
              </h3>
            </div>
            <Link
              to="/workout"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
            >
              <Camera className="h-3.5 w-3.5" />
              Open Workout Tracker
            </Link>
          </div>
          {summary.recent_workouts.length === 0 ? (
            <div className="mt-3">
              <p className="text-sm text-slate-600">
                No workout sessions recorded yet.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Launch the AI Webcam Workout Tracker to record Squats or Push-ups.
              </p>
            </div>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {summary.recent_workouts.map((w) => (
                <li
                  key={w.id}
                  className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-800">{w.exercise_name}</p>
                    <p className="text-slate-500">
                      {new Date(w.started_at).toLocaleDateString()} · {w.total_reps} reps · Form{' '}
                      {w.avg_form_score}/100
                    </p>
                  </div>
                  <span className="font-semibold text-emerald-700">
                    {w.estimated_calories} kcal
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <UtensilsCrossed className="h-5 w-5 text-emerald-600" />
              <h3 className="text-sm font-semibold text-slate-900">
                Today&apos;s Food Diary
              </h3>
            </div>
            <Link
              to="/food-diary"
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              Open Food Diary
            </Link>
          </div>
          {summary.recent_food_logs.length === 0 ? (
            <div className="mt-3">
              <p className="text-sm text-slate-600">
                No meals logged for {nutrition.summary_date}.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Search Indian &amp; South Indian foods or add custom meals in Food Diary.
              </p>
            </div>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {summary.recent_food_logs.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-800">{entry.food_name}</p>
                    <p className="capitalize text-slate-500">
                      {entry.meal_category} · {entry.serving_quantity} ×{' '}
                      {entry.serving_unit} · Protein {entry.protein_g}g
                    </p>
                  </div>
                  <span className="font-semibold text-emerald-700">
                    {entry.calories} kcal
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <p className="text-xs text-slate-500">{summary.disclaimer}</p>
    </div>
  )
}
