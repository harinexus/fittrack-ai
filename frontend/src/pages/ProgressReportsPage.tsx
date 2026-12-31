import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  BarChart3,
  FileText,
  Sparkles,
  TrendingUp,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  fetchReportsOverview,
  fetchWeeklyReports,
  generateWeeklyReport,
} from '../api/assistant_reports'
import { getApiErrorMessage } from '../api/client'
import { Alert } from '../components/common/Alert'
import type { ReportsOverview, WeeklyReport } from '../types/assistant_reports'

export function ProgressReportsPage() {
  const [windowDays, setWindowDays] = useState(14)
  const [overview, setOverview] = useState<ReportsOverview | null>(null)
  const [weeklyReports, setWeeklyReports] = useState<WeeklyReport[]>([])
  const [loading, setLoading] = useState(true)
  const [generatingWeekly, setGeneratingWeekly] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const loadReports = useCallback(async () => {
    setError(null)
    try {
      const [ov, wk] = await Promise.all([
        fetchReportsOverview(windowDays),
        fetchWeeklyReports(),
      ])
      setOverview(ov)
      setWeeklyReports(wk)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load progress reports.'))
    } finally {
      setLoading(false)
    }
  }, [windowDays])

  useEffect(() => {
    void loadReports()
  }, [loadReports])

  const handleGenerateWeekly = async () => {
    setError(null)
    setStatusMsg(null)
    setGeneratingWeekly(true)
    try {
      const created = await generateWeeklyReport()
      setWeeklyReports((prev) => {
        const filtered = prev.filter((item) => item.id !== created.id)
        return [created, ...filtered]
      })
      setStatusMsg('Weekly progress summary generated and saved to PostgreSQL.')
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to generate weekly report.'))
    } finally {
      setGeneratingWeekly(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[45vh] items-center justify-center">
        <p className="text-sm text-slate-500">
          Analyzing workout and nutrition records...
        </p>
      </div>
    )
  }

  const chartData =
    overview?.daily_series.map((pt) => ({
      date: new Date(pt.log_date).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      }),
      Calories: pt.calories_consumed,
      Protein: pt.protein_g,
      WorkoutMinutes: pt.workout_minutes,
      Reps: pt.total_reps,
      WaterLiters: Number((pt.water_ml / 1000).toFixed(2)),
    })) ?? []

  const corr = overview?.correlation

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Progress Reports &amp; Correlation Analytics
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Multi-day workout, nutrition, hydration trends, weekly reports, and
            Pandas/Scikit-learn pattern analysis.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {[7, 14, 30].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setWindowDays(d)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
                windowDays === d
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {d} Days
            </button>
          ))}
          <button
            type="button"
            disabled={generatingWeekly}
            onClick={() => void handleGenerateWeekly()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {generatingWeekly ? 'Generating...' : 'Generate Weekly Report'}
          </button>
        </div>
      </div>

      {error && <Alert variant="error" message={error} />}
      {statusMsg && <Alert variant="success" message={statusMsg} />}

      {overview && (
        <>
          {/* Overview KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-xs font-semibold uppercase text-slate-500">
                Workouts ({overview.window_days}d)
              </span>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {overview.total_workouts} sessions
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {overview.total_reps} reps · {overview.total_workout_minutes} min
                {overview.avg_form_score !== null
                  ? ` · Form ${overview.avg_form_score}/100`
                  : ''}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-xs font-semibold uppercase text-slate-500">
                Avg Daily Intake (Logged Days)
              </span>
              <p className="mt-2 text-2xl font-bold text-emerald-700">
                {overview.avg_daily_calories} kcal
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Avg protein: {overview.avg_daily_protein_g} g/day
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-xs font-semibold uppercase text-slate-500">
                Avg Hydration (Logged Days)
              </span>
              <p className="mt-2 text-2xl font-bold text-sky-700">
                {overview.avg_daily_water_ml} ml
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Goal adherence: {corr?.hydration_adherence_percent ?? 0}%
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-xs font-semibold uppercase text-slate-500">
                Weight Change ({overview.window_days}d)
              </span>
              <p className="mt-2 text-2xl font-bold text-indigo-700">
                {corr?.weight_change_kg !== null && corr?.weight_change_kg !== undefined
                  ? `${corr.weight_change_kg > 0 ? '+' : ''}${corr.weight_change_kg} kg`
                  : 'Need 2+ logs'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {corr?.weight_trend_slope_kg_per_checkin !== null &&
                corr?.weight_trend_slope_kg_per_checkin !== undefined
                  ? `Slope: ${corr.weight_trend_slope_kg_per_checkin} kg/check-in`
                  : 'Log weights regularly to track trend'}
              </p>
            </div>
          </div>

          {/* Charts */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-emerald-600" />
                <h2 className="text-base font-semibold text-slate-900">
                  Calorie Intake &amp; Protein Trend
                </h2>
              </div>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                    <YAxis yAxisId="left" stroke="#10b981" fontSize={11} />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      stroke="#0f766e"
                      fontSize={11}
                    />
                    <Tooltip />
                    <Legend />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="Calories"
                      name="Calories (kcal)"
                      stroke="#10b981"
                      strokeWidth={2}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="Protein"
                      name="Protein (g)"
                      stroke="#0f766e"
                      strokeWidth={2}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-indigo-600" />
                <h2 className="text-base font-semibold text-slate-900">
                  Workout Repetitions &amp; Duration
                </h2>
              </div>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                    <YAxis stroke="#64748b" fontSize={11} />
                    <Tooltip />
                    <Legend />
                    <Bar
                      dataKey="Reps"
                      name="Total Reps"
                      fill="#6366f1"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="WorkoutMinutes"
                      name="Minutes"
                      fill="#0ea5e9"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Workout & Nutrition Correlation Analysis */}
          {corr && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-emerald-600" />
                <h2 className="text-lg font-semibold text-slate-900">
                  Workout &amp; Nutrition Correlation Insights
                </h2>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl bg-slate-50 p-3.5 text-xs">
                  <span className="text-slate-500">Workout Consistency</span>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    {corr.workout_consistency_percent}%
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3.5 text-xs">
                  <span className="text-slate-500">Protein Adherence</span>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    {corr.protein_adherence_percent !== null
                      ? `${corr.protein_adherence_percent}%`
                      : 'No food logs'}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3.5 text-xs">
                  <span className="text-slate-500">Calorie Adherence</span>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    {corr.calorie_adherence_percent !== null
                      ? `${corr.calorie_adherence_percent}%`
                      : 'No food logs'}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3.5 text-xs">
                  <span className="text-slate-500">Hydration Target Met</span>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    {corr.hydration_adherence_percent}%
                  </p>
                </div>
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase text-slate-500">
                    Statistical Patterns
                  </h3>
                  {corr.insights.map((ins, i) => (
                    <div
                      key={i}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                    >
                      <p className="font-semibold text-slate-900">{ins.metric_pair}</p>
                      <p className="mt-0.5 text-slate-600">{ins.observation}</p>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase text-slate-500">
                    Actionable Observations
                  </h3>
                  <ul className="space-y-2">
                    {corr.suggestions.map((sug, i) => (
                      <li
                        key={i}
                        className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 text-xs text-slate-700"
                      >
                        {sug}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <p className="mt-4 text-xs font-medium text-amber-700">
                {corr.causation_disclaimer}
              </p>
            </section>
          )}
        </>
      )}

      {/* Weekly Report Snapshots */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2">
          <FileText className="h-5 w-5 text-slate-700" />
          <h2 className="text-lg font-semibold text-slate-900">
            Saved Weekly Progress Summaries
          </h2>
        </div>

        {weeklyReports.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            No weekly summaries saved yet. Click &ldquo;Generate Weekly Report&rdquo;
            above to create this week&apos;s snapshot.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {weeklyReports.map((rep) => (
              <div
                key={rep.id}
                className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    {rep.week_start_date} to {rep.week_end_date}
                  </span>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                    {rep.workouts_completed} workouts · {rep.total_reps} reps ·{' '}
                    {rep.generation_source}
                  </span>
                </div>
                <p className="mt-2 leading-relaxed text-slate-700">
                  {rep.summary_text}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
