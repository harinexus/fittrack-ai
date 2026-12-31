import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  Bell,
  Camera,
  CheckCircle2,
  RefreshCw,
  Save,
  ShieldCheck,
  Volume2,
} from 'lucide-react'
import { getApiErrorMessage } from '../api/client'
import {
  fetchNotificationPreferences,
  savePushSubscription,
  updateNotificationPreferences,
} from '../api/notifications'
import { Alert } from '../components/common/Alert'
import { useAuth } from '../context/AuthContext'
import { useNotifications } from '../context/NotificationContext'
import { LANGUAGE_OPTIONS } from '../types/auth'
import type { NotificationPreferences } from '../types/notifications'
import { hasNativeBrowserVoice, speakCue } from '../utils/voiceCoach'

const SAMPLE_PHRASES: Record<string, string> = {
  'en-IN': 'FitTrack AI voice coach ready. Keep your back straight and steady.',
  'ta-IN': 'FitTrack AI குரல் பயிற்சி தயார். முதுகை நேராக வைத்திருங்கள்.',
  'hi-IN': 'FitTrack AI वॉइस कोच तैयार है। अपनी पीठ सीधी रखें।',
  'te-IN': 'FitTrack AI వాయిస్ కోచ్ సిద్ధంగా ఉంది. మీ వీపును నిటారుగా ఉంచండి.',
  'kn-IN': 'FitTrack AI ಧ್ವನಿ ತರಬೇತಿ ಸಿದ್ಧವಾಗಿದೆ. ಬೆನ್ನು ನೇರವಾಗಿಡಿ.',
  'ml-IN': 'FitTrack AI വോയ്‌സ് കോച്ച് തയ്യാറാണ്. നട്ടെല്ല് നേരെ വയ്ക്കുക.',
}

export function SettingsPage() {
  const { user } = useAuth()
  const { ensureServiceWorker, evaluateNow } = useNotifications()
  const profile = user?.profile

  const [cameraStatus, setCameraStatus] = useState<string>('Not checked yet')
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  )
  const [speechNote, setSpeechNote] = useState<string | null>(null)

  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null)
  const [simTime, setSimTime] = useState('')
  const [savingPrefs, setSavingPrefs] = useState(false)
  const [evaluating, setEvaluating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [prefBanner, setPrefBanner] = useState<string | null>(null)

  const languageCode = profile?.preferred_language ?? 'en-IN'
  const languageLabel =
    LANGUAGE_OPTIONS.find((item) => item.value === languageCode)?.label ??
    languageCode

  useEffect(() => {
    const loadPrefs = async () => {
      try {
        const data = await fetchNotificationPreferences()
        setPrefs(data)
      } catch (err) {
        setError(getApiErrorMessage(err, 'Unable to load notification preferences.'))
      }
    }
    void loadPrefs()
  }, [])

  const handleCheckCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStatus('Webcam API unavailable in this browser context.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true })
      stream.getTracks().forEach((track) => track.stop())
      setCameraStatus('Camera permission granted and device ready.')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Permission denied'
      setCameraStatus(`Camera check failed: ${msg}`)
    }
  }

  const handleTestVoice = () => {
    const phrase = SAMPLE_PHRASES[languageCode] ?? SAMPLE_PHRASES['en-IN']
    const usesNeural =
      !languageCode.toLowerCase().startsWith('en') || !hasNativeBrowserVoice(languageCode)
    speakCue(phrase, languageCode, true)
    setSpeechNote(
      usesNeural
        ? `Speaking in ${languageLabel} via Neural Regional Voice audio (text captions remain available).`
        : `Speaking in ${languageLabel} using your browser voice.`,
    )
  }

  const handleEnableBrowserNotifications = async () => {
    setError(null)
    setPrefBanner(null)
    if (typeof Notification === 'undefined') {
      setNotifPermission('unsupported')
      setPrefBanner(
        'Browser Notification API is unsupported here; reminders will appear in the in-app bell.',
      )
      return
    }

    const permission = await Notification.requestPermission()
    setNotifPermission(permission)
    const reg = await ensureServiceWorker()

    if (permission === 'granted') {
      let pushSaved = false
      if (reg && 'pushManager' in reg) {
        try {
          const existingSub = await reg.pushManager.getSubscription()
          if (existingSub) {
            const subJson = existingSub.toJSON()
            if (subJson.endpoint) {
              const updated = await savePushSubscription({
                endpoint: subJson.endpoint,
                keys: (subJson.keys as Record<string, string>) ?? {},
              })
              setPrefs(updated)
              pushSaved = true
            }
          }
        } catch {
          // PushManager requires VAPID key when creating a new subscription; Service Worker showNotification still works
        }
      }
      if (!pushSaved) {
        const updated = await updateNotificationPreferences({
          browser_notifications_enabled: true,
        })
        setPrefs(updated)
      }
      setPrefBanner(
        reg
          ? 'Browser & Service Worker notifications enabled (mirrored in-app as well).'
          : 'Browser notifications enabled.',
      )
    } else {
      setPrefBanner(
        'Browser permission not granted; reminders will safely display inside the in-app bell.',
      )
    }
  }

  const handleSavePrefs = async (e: FormEvent) => {
    e.preventDefault()
    if (!prefs) return
    setError(null)
    setPrefBanner(null)
    setSavingPrefs(true)

    const browserOffset = -new Date().getTimezoneOffset()

    try {
      const updated = await updateNotificationPreferences({
        ...prefs,
        timezone_offset_minutes: browserOffset,
      })
      setPrefs(updated)
      setPrefBanner('Smart notification schedule and preferences saved.')
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to save notification preferences.'))
    } finally {
      setSavingPrefs(false)
    }
  }

  const handleRunEvaluation = async () => {
    setError(null)
    setPrefBanner(null)
    setEvaluating(true)
    try {
      const created = await evaluateNow(simTime.trim() || undefined)
      setPrefBanner(
        created.length > 0
          ? `Triggered ${created.length} due reminder(s). Check the notification bell in the sidebar!`
          : 'No new reminders due right now (already sent today, inside quiet hours, or goals already logged).',
      )
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to evaluate reminders.'))
    } finally {
      setEvaluating(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Settings, Notifications &amp; Privacy
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Configure smart reminder schedules, browser/Service Worker alerts, and verify
          device readiness.
        </p>
      </div>

      {error && <Alert variant="error" message={error} />}
      {prefBanner && <Alert variant="success" message={prefBanner} />}
      {speechNote && <Alert variant="info" message={speechNote} />}

      {/* Account Summary */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Account</h2>
            <p className="mt-1 text-sm text-slate-600">
              Signed in as <strong>{user?.email}</strong> · Preferred coaching language:{' '}
              <strong>{languageLabel}</strong>
            </p>
          </div>
          <Link
            to="/profile"
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Update Language or Password
          </Link>
        </div>
      </section>

      {/* Browser Diagnostics */}
      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-slate-900">
            <Camera className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-semibold">Webcam Access</h3>
          </div>
          <p className="mt-2 text-xs text-slate-600">Status: {cameraStatus}</p>
          <button
            type="button"
            onClick={() => void handleCheckCamera()}
            className="mt-4 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Test Camera Permission
          </button>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-slate-900">
            <Volume2 className="h-4 w-4 text-teal-600" />
            <h3 className="text-sm font-semibold">Voice Coaching</h3>
          </div>
          <p className="mt-2 text-xs text-slate-600">
            Target locale: {languageLabel}
          </p>
          <button
            type="button"
            onClick={handleTestVoice}
            className="mt-4 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Test Voice Coaching
          </button>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-slate-900">
            <Bell className="h-4 w-4 text-indigo-600" />
            <h3 className="text-sm font-semibold">Service Worker &amp; Alerts</h3>
          </div>
          <p className="mt-2 text-xs text-slate-600">
            Browser permission: <strong className="capitalize">{notifPermission}</strong>
          </p>
          <button
            type="button"
            onClick={() => void handleEnableBrowserNotifications()}
            className="mt-4 w-full rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Enable Browser Alerts
          </button>
        </div>
      </section>

      {/* Smart Notification Schedule Form */}
      {prefs && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Smart Notification Preferences
              </h2>
              <p className="text-xs text-slate-500">
                APScheduler checks due reminders every 15 minutes with per-window
                deduplication and quiet-hour protection.
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleSavePrefs(e)} className="mt-5 space-y-5">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { key: 'meal_reminders_enabled', label: 'Meal Reminders' },
                { key: 'water_reminders_enabled', label: 'Water Reminders' },
                { key: 'workout_reminders_enabled', label: 'Planned Workout Reminders' },
                { key: 'missed_workout_alerts_enabled', label: 'Missed Workout Alerts' },
                { key: 'daily_summary_enabled', label: 'Daily Progress Updates' },
                { key: 'weekly_summary_enabled', label: 'Weekly Progress Summaries' },
              ].map(({ key, label }) => {
                const k = key as keyof NotificationPreferences
                return (
                  <label
                    key={key}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
                  >
                    <span className="font-medium text-slate-700">{label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(prefs[k])}
                      onChange={(e) =>
                        setPrefs({ ...prefs, [k]: e.target.checked })
                      }
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                  </label>
                )
              })}
            </div>

            <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Breakfast
                </label>
                <input
                  type="time"
                  value={prefs.breakfast_time}
                  onChange={(e) =>
                    setPrefs({ ...prefs, breakfast_time: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Lunch
                </label>
                <input
                  type="time"
                  value={prefs.lunch_time}
                  onChange={(e) =>
                    setPrefs({ ...prefs, lunch_time: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Dinner
                </label>
                <input
                  type="time"
                  value={prefs.dinner_time}
                  onChange={(e) =>
                    setPrefs({ ...prefs, dinner_time: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Workout
                </label>
                <input
                  type="time"
                  value={prefs.workout_time}
                  onChange={(e) =>
                    setPrefs({ ...prefs, workout_time: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Water Interval (min)
                </label>
                <input
                  type="number"
                  min={30}
                  max={360}
                  step={15}
                  value={prefs.water_interval_minutes}
                  onChange={(e) =>
                    setPrefs({
                      ...prefs,
                      water_interval_minutes: Number(e.target.value) || 120,
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Quiet Hours
                </label>
                <div className="mt-1 flex items-center gap-1">
                  <input
                    type="time"
                    value={prefs.quiet_hours_start}
                    onChange={(e) =>
                      setPrefs({ ...prefs, quiet_hours_start: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-1.5 py-2 text-xs"
                  />
                  <span className="text-xs text-slate-400">–</span>
                  <input
                    type="time"
                    value={prefs.quiet_hours_end}
                    onChange={(e) =>
                      setPrefs({ ...prefs, quiet_hours_end: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-1.5 py-2 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <button
                type="submit"
                disabled={savingPrefs}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {savingPrefs ? 'Saving...' : 'Save Preferences'}
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="time"
                  value={simTime}
                  onChange={(e) => setSimTime(e.target.value)}
                  aria-label="Optional test time HH:MM"
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={evaluating}
                  onClick={() => void handleRunEvaluation()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {evaluating ? 'Evaluating...' : 'Evaluate Reminders Now'}
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      {/* Privacy & Security Commitments */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-emerald-600" />
          <h2 className="text-base font-semibold text-slate-900">
            Privacy, Security &amp; Wellness Boundaries
          </h2>
        </div>
        <ul className="mt-4 space-y-2.5 text-sm text-slate-600">
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              <strong>On-Device Pose Processing:</strong> Webcam footage is processed
              locally in your browser with MediaPipe. Continuous video streams are never
              uploaded to the backend or Gemini API.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              <strong>API Key Isolation:</strong> Gemini API credentials remain solely in
              backend environment configuration and are never bundled into frontend code.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              <strong>Non-Medical Guidance:</strong> Calorie goals, form scores, and AI
              recommendations are general wellness aids, not clinical diagnoses.
            </span>
          </li>
        </ul>
      </section>
    </div>
  )
}
