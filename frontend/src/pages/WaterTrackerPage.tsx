import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Calendar, Droplets, Plus, Trash2 } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { getApiErrorMessage } from '../api/client'
import {
  deleteWaterLog,
  fetchDailyWater,
  fetchWaterHistory,
  logWaterIntake,
  updateWaterGoal,
} from '../api/tracking'
import { Alert } from '../components/common/Alert'
import { useAuth } from '../context/AuthContext'
import type { DailyWaterSummary, WaterHistoryDay } from '../types/tracking'

const WATER_PRESETS = [
  { label: '+200 ml Glass', amount: 200 },
  { label: '+250 ml Cup', amount: 250 },
  { label: '+500 ml Bottle', amount: 500 },
  { label: '+750 ml Flask', amount: 750 },
]

export function WaterTrackerPage() {
  const { refreshUser } = useAuth()
  const [selectedDate, setSelectedDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  )
  const [summary, setSummary] = useState<DailyWaterSummary | null>(null)
  const [history, setHistory] = useState<WaterHistoryDay[]>([])

  const [customMl, setCustomMl] = useState('')
  const [goalInput, setGoalInput] = useState('2500')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const loadWater = useCallback(async () => {
    setError(null)
    try {
      const [dailyData, historyData] = await Promise.all([
        fetchDailyWater(selectedDate),
        fetchWaterHistory(7),
      ])
      setSummary(dailyData)
      setGoalInput(String(dailyData.daily_water_goal_ml))
      setHistory(historyData)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load water tracker data.'))
    } finally {
      setLoading(false)
    }
  }, [selectedDate])

  useEffect(() => {
    void loadWater()
  }, [loadWater])

  const handleAddWater = async (amountMl: number) => {
    setError(null)
    setStatusMessage(null)
    setSaving(true)
    try {
      await logWaterIntake(amountMl)
      setCustomMl('')
      setStatusMessage(`Logged ${amountMl} ml of water.`)
      await loadWater()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to log water intake.'))
    } finally {
      setSaving(false)
    }
  }

  const handleCustomSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const ml = Number(customMl)
    if (!ml || ml <= 0) return
    await handleAddWater(ml)
  }

  const handleUpdateGoal = async (e: FormEvent) => {
    e.preventDefault()
    const target = Number(goalInput)
    if (!target) return
    setError(null)
    setStatusMessage(null)
    setSaving(true)
    try {
      const updated = await updateWaterGoal(target)
      await Promise.all([loadWater(), refreshUser()])
      setStatusMessage(`Daily hydration goal updated to ${updated} ml.`)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to update hydration goal.'))
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteEntry = async (entryId: number) => {
    setError(null)
    try {
      await deleteWaterLog(entryId)
      setStatusMessage('Water log removed.')
      await loadWater()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to remove water entry.'))
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[45vh] items-center justify-center">
        <p className="text-sm text-slate-500">Loading hydration tracker...</p>
      </div>
    )
  }

  const chartData = history.map((d) => ({
    day: new Date(d.log_date).toLocaleDateString(undefined, {
      weekday: 'short',
      day: 'numeric',
    }),
    Consumed: d.total_ml,
    Goal: d.goal_ml,
  }))

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Water Tracker
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Track daily hydration intake, adjust your water goal, and monitor weekly consistency.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 shadow-sm">
          <Calendar className="h-4 w-4 text-slate-500" />
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            aria-label="Select water tracking date"
            className="text-sm font-medium text-slate-800 focus:outline-none"
          />
        </div>
      </div>

      {error && <Alert variant="error" message={error} />}
      {statusMessage && <Alert variant="success" message={statusMessage} />}

      {summary && (
        <>
          <div className="grid gap-6 lg:grid-cols-3">
            {/* Hydration Progress + Quick Add */}
            <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-100 text-sky-600">
                    <Droplets className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase text-slate-500">
                      Hydration Progress ({summary.summary_date})
                    </p>
                    <p className="text-2xl font-bold text-slate-900">
                      {summary.total_consumed_ml}{' '}
                      <span className="text-sm font-medium text-slate-400">
                        / {summary.daily_water_goal_ml} ml
                      </span>
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">
                  {summary.completion_percent}% · Remaining: {summary.remaining_ml} ml
                </span>
              </div>

              <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-sky-500 transition-all"
                  style={{ width: `${summary.completion_percent}%` }}
                />
              </div>

              <div>
                <p className="mb-2.5 text-xs font-semibold uppercase text-slate-500">
                  Quick Log Intake
                </p>
                <div className="flex flex-wrap gap-2.5">
                  {WATER_PRESETS.map((preset) => (
                    <button
                      key={preset.amount}
                      type="button"
                      disabled={saving}
                      onClick={() => void handleAddWater(preset.amount)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <form
                onSubmit={(e) => void handleCustomSubmit(e)}
                className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4"
              >
                <input
                  type="number"
                  min={10}
                  max={5000}
                  required
                  value={customMl}
                  onChange={(e) => setCustomMl(e.target.value)}
                  placeholder="Custom amount (ml)"
                  className="w-48 rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  Add Custom Water
                </button>
              </form>
            </section>

            {/* Daily Goal Card */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">
                Daily Hydration Goal
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Adjust your target between 500 ml and 8000 ml.
              </p>
              <form
                onSubmit={(e) => void handleUpdateGoal(e)}
                className="mt-4 space-y-3"
              >
                <input
                  type="number"
                  min={500}
                  max={8000}
                  step={50}
                  required
                  value={goalInput}
                  onChange={(e) => setGoalInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full rounded-xl border border-sky-600 px-4 py-2 text-sm font-semibold text-sky-700 hover:bg-sky-50 disabled:opacity-60"
                >
                  Save Water Goal
                </button>
              </form>

              <div className="mt-6 border-t border-slate-100 pt-4">
                <h3 className="text-xs font-semibold uppercase text-slate-500">
                  Entries ({summary.summary_date})
                </h3>
                {summary.entries.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-400">
                    No water intake logged for this date.
                  </p>
                ) : (
                  <ul className="mt-2.5 max-h-44 space-y-2 overflow-y-auto pr-1">
                    {summary.entries.map((entry) => (
                      <li
                        key={entry.id}
                        className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
                      >
                        <span className="font-semibold text-slate-800">
                          {entry.amount_ml} ml
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-400">
                            {new Date(entry.logged_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleDeleteEntry(entry.id)}
                            aria-label="Delete water entry"
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>

          {/* 7-Day Hydration Chart */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">
              7-Day Hydration History
            </h2>
            <p className="text-xs text-slate-500">
              Daily total ml compared against your active target ({summary.daily_water_goal_ml} ml)
            </p>
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="day" stroke="#64748b" fontSize={12} />
                  <YAxis stroke="#64748b" fontSize={12} />
                  <Tooltip />
                  <ReferenceLine
                    y={summary.daily_water_goal_ml}
                    stroke="#0284c7"
                    strokeDasharray="4 4"
                  />
                  <Bar
                    dataKey="Consumed"
                    name="Water (ml)"
                    fill="#0ea5e9"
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
