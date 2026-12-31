import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Calendar, Droplets, Dumbbell, Flame, Info, Utensils } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { getApiErrorMessage } from '../api/client'
import { fetchDailyNutrition, fetchNutritionRange } from '../api/tracking'
import { Alert } from '../components/common/Alert'
import type { DailyNutritionTracking, NutritionRangePoint } from '../types/tracking'

function MacroMeter({
  label,
  consumed,
  target,
  colorClass,
}: {
  label: string
  consumed: number
  target: number
  colorClass: string
}) {
  const pct = target > 0 ? Math.min(100, Math.round((consumed / target) * 100)) : 0
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between text-sm">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="text-slate-600">
          <strong>{consumed} g</strong> / {target} g ({pct}%)
        </span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full transition-all ${colorClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

export function CalorieTrackerPage() {
  const [selectedDate, setSelectedDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  )
  const [rangeDays, setRangeDays] = useState(7)
  const [daily, setDaily] = useState<DailyNutritionTracking | null>(null)
  const [series, setSeries] = useState<NutritionRangePoint[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setError(null)
    try {
      const [d, s] = await Promise.all([
        fetchDailyNutrition(selectedDate),
        fetchNutritionRange(rangeDays),
      ])
      setDaily(d)
      setSeries(s)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load nutrition tracking data.'))
    } finally {
      setLoading(false)
    }
  }, [selectedDate, rangeDays])

  useEffect(() => {
    void loadData()
  }, [loadData])

  if (loading) {
    return (
      <div className="flex min-h-[45vh] items-center justify-center">
        <p className="text-sm text-slate-500">Loading calorie & nutrition metrics...</p>
      </div>
    )
  }

  const trendChartData = series.map((pt) => ({
    day: new Date(pt.log_date).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    }),
    Intake: pt.calories_consumed,
    ExerciseBurn: pt.exercise_calories_burned,
    Target: pt.calorie_target,
  }))

  const mealChartData = daily
    ? [
        { meal: 'Breakfast', calories: daily.meal_breakdown.breakfast ?? 0 },
        { meal: 'Lunch', calories: daily.meal_breakdown.lunch ?? 0 },
        { meal: 'Dinner', calories: daily.meal_breakdown.dinner ?? 0 },
        { meal: 'Snacks', calories: daily.meal_breakdown.snacks ?? 0 },
      ]
    : []

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Calorie & Nutrition Tracker
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Monitor daily food intake, macronutrients, hydration, and estimated workout burn.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
            <Calendar className="h-4 w-4 text-slate-500" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              aria-label="Select calorie tracking date"
              className="text-sm font-medium text-slate-800 focus:outline-none"
            />
          </div>
          <Link
            to="/food-diary"
            className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            Log Meal
          </Link>
        </div>
      </div>

      {error && <Alert variant="error" message={error} />}

      {daily && (
        <>
          <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-sky-950">
            <div className="flex items-start gap-2.5">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
              <span>{daily.energy_note}</span>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-xs font-semibold uppercase text-slate-500">
                Daily Target
              </span>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {daily.calorie_target} kcal
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                <span>Consumed</span>
                <Utensils className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-emerald-700">
                {daily.calories_consumed} kcal
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                <span>Remaining</span>
                <Flame className="h-4 w-4 text-amber-500" />
              </div>
              <p
                className={`mt-2 text-2xl font-bold ${
                  daily.remaining_calories < 0 ? 'text-rose-600' : 'text-slate-900'
                }`}
              >
                {daily.remaining_calories} kcal
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                <span>Exercise Burn (Est.)</span>
                <Dumbbell className="h-4 w-4 text-indigo-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-indigo-600">
                {daily.exercise_calories_burned} kcal
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                <span>Water</span>
                <Droplets className="h-4 w-4 text-sky-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-sky-700">
                {daily.water_consumed_ml} ml
              </p>
              <p className="text-xs text-slate-400">
                Target: {daily.water_target_ml} ml
              </p>
            </div>
          </div>

          {/* Macronutrients & Meal Distribution */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">
                Macronutrient Progress ({daily.summary_date})
              </h2>
              <div className="mt-5 space-y-5">
                <MacroMeter
                  label="Protein"
                  consumed={daily.protein_consumed_g}
                  target={daily.protein_target_g}
                  colorClass="bg-teal-500"
                />
                <MacroMeter
                  label="Carbohydrates"
                  consumed={daily.carbs_consumed_g}
                  target={daily.carbs_target_g}
                  colorClass="bg-amber-500"
                />
                <MacroMeter
                  label="Fat"
                  consumed={daily.fat_consumed_g}
                  target={daily.fat_target_g}
                  colorClass="bg-indigo-500"
                />
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">
                Calories by Meal Slot
              </h2>
              <div className="mt-4 h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={mealChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="meal" stroke="#64748b" fontSize={12} />
                    <YAxis stroke="#64748b" fontSize={12} />
                    <Tooltip />
                    <Bar
                      dataKey="calories"
                      name="Calories (kcal)"
                      fill="#10b981"
                      radius={[8, 8, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Multi-day Trend */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Calorie Intake vs. Exercise Burn Trend
                </h2>
                <p className="text-xs text-slate-500">
                  Displayed side-by-side without subtracting workout burn from food logs
                </p>
              </div>
              <div className="flex gap-2">
                {[7, 14].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setRangeDays(d)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                      rangeDays === d
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Last {d} Days
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="day" stroke="#64748b" fontSize={12} />
                  <YAxis stroke="#64748b" fontSize={12} />
                  <Tooltip />
                  <Legend />
                  <Bar
                    dataKey="Intake"
                    name="Food Intake (kcal)"
                    fill="#10b981"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="ExerciseBurn"
                    name="Est. Exercise Burn (kcal)"
                    fill="#6366f1"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </>
      )}
    </div>
  )
}
