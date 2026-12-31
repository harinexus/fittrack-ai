import { useCallback, useEffect, useRef, useState } from 'react'
import {
  DrawingUtils,
  FilesetResolver,
  PoseLandmarker,
} from '@mediapipe/tasks-vision'
import {
  Activity,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  Flame,
  Mic,
  MicOff,
  Pause,
  Play,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react'
import { getApiErrorMessage } from '../api/client'
import {
  fetchExercises,
  fetchWorkoutSessionDetail,
  fetchWorkoutSessions,
  startWorkoutSession,
  updateWorkoutSession,
} from '../api/workouts'
import { Alert } from '../components/common/Alert'
import { useAuth } from '../context/AuthContext'
import { LANGUAGE_OPTIONS } from '../types/auth'
import type {
  Exercise,
  SessionStatus,
  WorkoutSession,
  WorkoutSessionDetail,
} from '../types/workout'
import {
  createPoseEngine,
  estimateMetCalories,
  type ExercisePoseEngine,
  type FrameAnalysis,
} from '../utils/poseEngine'
import {
  formatRepAnnouncement,
  getLocalizedCue,
  isSpeechRecognitionSupported,
  isVoiceSpeaking,
  preloadWorkoutVoiceCues,
  REGIONAL_SAMPLE_COMMANDS,
  speakCue,
  startVoiceCommandListener,
  stopSpeaking,
  type VoiceCommandAction,
  type VoiceCommandSession,
} from '../utils/voiceCoach'

const LOCAL_WASM_PATH = '/mediapipe/wasm'
const LOCAL_MODEL_PATH = '/mediapipe/models/pose_landmarker_lite.task'
const FALLBACK_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

async function loadPoseLandmarker(): Promise<PoseLandmarker> {
  const vision = await FilesetResolver.forVisionTasks(LOCAL_WASM_PATH)
  const modelUrls = [LOCAL_MODEL_PATH, FALLBACK_MODEL_URL]

  for (const modelAssetPath of modelUrls) {
    for (const delegate of ['GPU', 'CPU'] as const) {
      try {
        return await PoseLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath, delegate },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        })
      } catch {
        // Try next delegate or model path
      }
    }
  }
  throw new Error('Unable to initialize MediaPipe Pose Landmarker.')
}

export function WorkoutTrackerPage() {
  const { user } = useAuth()
  const profileLanguage = user?.profile?.preferred_language ?? 'en-IN'
  const weightKg = user?.profile?.weight_kg ?? null
  const [languageCode, setLanguageCode] = useState<string>(profileLanguage)
  const languageLabel =
    LANGUAGE_OPTIONS.find((item) => item.value === languageCode)?.label ??
    languageCode

  useEffect(() => {
    setLanguageCode(profileLanguage)
  }, [profileLanguage])

  // Catalog & history
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [selectedSlug, setSelectedSlug] = useState<string>('squat')
  const [history, setHistory] = useState<WorkoutSession[]>([])
  const [selectedSessionDetail, setSelectedSessionDetail] =
    useState<WorkoutSessionDetail | null>(null)
  const [loadingPage, setLoadingPage] = useState(true)

  // Camera & MediaPipe state
  const [cameraReady, setCameraReady] = useState(false)
  const [modelLoading, setModelLoading] = useState(false)
  const [voiceEnabled, setVoiceEnabled] = useState(true)
  const [voiceCommandsActive, setVoiceCommandsActive] = useState(false)
  const [lastVoiceTranscript, setLastVoiceTranscript] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [statusBanner, setStatusBanner] = useState<string | null>(null)

  // Active workout state
  const [activeSessionId, setActiveSessionId] = useState<number | null>(null)
  const [sessionStatus, setSessionStatus] = useState<SessionStatus | 'idle'>('idle')
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [liveAnalysis, setLiveAnalysis] = useState<FrameAnalysis>({
    state: 'ready',
    primaryAngle: null,
    secondaryAngle: null,
    repCount: 0,
    currentFormScore: 0,
    feedbackCode: 'good_posture',
    feedbackMessage: 'Enable camera and start a workout.',
    bodyVisible: false,
    repCompleted: null,
  })
  const [avgFormScore, setAvgFormScore] = useState(0)
  const [localizedCaption, setLocalizedCaption] = useState(
    'Enable your camera to begin local pose coaching.',
  )

  // Refs for RAF loop & cleanup
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const poseLandmarkerRef = useRef<PoseLandmarker | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafIdRef = useRef<number | null>(null)
  const lastVideoTimeRef = useRef<number>(-1)
  const engineRef = useRef<ExercisePoseEngine>(createPoseEngine('squat'))
  const sessionStatusRef = useRef<SessionStatus | 'idle'>('idle')
  const voiceEnabledRef = useRef<boolean>(true)
  const languageRef = useRef<string>(languageCode)
  const lastSpeechAtRef = useRef<number>(0)
  const lastRepSpeechAtRef = useRef<number>(0)
  const startupMuteUntilRef = useRef<number>(0)
  const lastSpokenCodeRef = useRef<string>('')
  const mistakeStreakCodeRef = useRef<string>('')
  const mistakeStreakCountRef = useRef<number>(0)
  const drawingUtilsRef = useRef<DrawingUtils | null>(null)
  const drawingCtxRef = useRef<CanvasRenderingContext2D | null>(null)
  const lastHudSyncAtRef = useRef<number>(0)
  const prevHudFeedbackRef = useRef<string>('')
  const prevHudStateRef = useRef<string>('')
  const prevHudVisibleRef = useRef<boolean | null>(null)
  const voiceCmdSessionRef = useRef<VoiceCommandSession | null>(null)
  const voiceActionHandlerRef = useRef<(action: VoiceCommandAction) => void>(() => {})

  useEffect(() => {
    sessionStatusRef.current = sessionStatus
  }, [sessionStatus])

  useEffect(() => {
    voiceEnabledRef.current = voiceEnabled
  }, [voiceEnabled])

  useEffect(() => {
    languageRef.current = languageCode
    if (voiceEnabled && cameraReady) {
      void preloadWorkoutVoiceCues(languageCode)
    }
  }, [languageCode, voiceEnabled, cameraReady])

  const selectedExercise =
    exercises.find((item) => item.slug === selectedSlug) ?? exercises[0] ?? null

  const loadInitialData = useCallback(async () => {
    setError(null)
    try {
      const [exList, sessionList] = await Promise.all([
        fetchExercises(),
        fetchWorkoutSessions(15),
      ])
      setExercises(exList)
      if (exList.length > 0) {
        setSelectedSlug((prev) =>
          exList.some((e) => e.slug === prev) ? prev : exList[0].slug,
        )
      }
      setHistory(sessionList)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load exercises and workout history.'))
    } finally {
      setLoadingPage(false)
    }
  }, [])

  useEffect(() => {
    void loadInitialData()
  }, [loadInitialData])

  // Active workout timer (only increments while status === 'in_progress')
  useEffect(() => {
    if (sessionStatus !== 'in_progress') return
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [sessionStatus])

  const stopCamera = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current)
      rafIdRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    drawingUtilsRef.current = null
    drawingCtxRef.current = null
    setCameraReady(false)
  }, [])

  useEffect(() => {
    return () => {
      voiceCmdSessionRef.current?.stop()
      voiceCmdSessionRef.current = null
      stopSpeaking()
      stopCamera()
      poseLandmarkerRef.current?.close()
      poseLandmarkerRef.current = null
    }
  }, [stopCamera])

  const runPoseDetectionLoop = useCallback(() => {
    const video = videoRef.current
    const canvas = canvasRef.current
    const landmarker = poseLandmarkerRef.current

    if (!video || !canvas || !landmarker || !streamRef.current) {
      return
    }

    if (video.readyState >= 2 && video.currentTime !== lastVideoTimeRef.current) {
      lastVideoTimeRef.current = video.currentTime
      if (
        canvas.width !== video.videoWidth ||
        canvas.height !== video.videoHeight
      ) {
        canvas.width = video.videoWidth || 640
        canvas.height = video.videoHeight || 480
      }

      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        const result = landmarker.detectForVideo(video, performance.now())
        const poseLandmarks = result.landmarks?.[0]

        if (poseLandmarks && poseLandmarks.length > 0) {
          if (drawingCtxRef.current !== ctx) {
            drawingCtxRef.current = ctx
            drawingUtilsRef.current = new DrawingUtils(ctx)
          }
          const drawingUtils = drawingUtilsRef.current!
          drawingUtils.drawConnectors(poseLandmarks, PoseLandmarker.POSE_CONNECTIONS, {
            color: '#10b981',
            lineWidth: 3,
          })
          drawingUtils.drawLandmarks(poseLandmarks, {
            color: '#f59e0b',
            lineWidth: 1,
            radius: 4,
          })

          if (sessionStatusRef.current === 'in_progress') {
            const analysis = engineRef.current.processLandmarks(poseLandmarks)
            const now = Date.now()
            const localized = getLocalizedCue(
              languageRef.current,
              analysis.feedbackCode,
              analysis.feedbackMessage,
            )

            const hudChangedUrgently =
              Boolean(analysis.repCompleted) ||
              analysis.feedbackCode !== prevHudFeedbackRef.current ||
              analysis.state !== prevHudStateRef.current ||
              analysis.bodyVisible !== prevHudVisibleRef.current
            if (hudChangedUrgently || now - lastHudSyncAtRef.current >= 120) {
              setLiveAnalysis(analysis)
              setAvgFormScore(engineRef.current.getAverageFormScore())
              setLocalizedCaption(
                analysis.repCompleted
                  ? `${analysis.repCount}. ${localized}`
                  : localized,
              )
              lastHudSyncAtRef.current = now
              prevHudFeedbackRef.current = analysis.feedbackCode
              prevHudStateRef.current = analysis.state
              prevHudVisibleRef.current = analysis.bodyVisible
            }

            if (analysis.repCompleted) {
              const spoken = formatRepAnnouncement(
                analysis.repCount,
                languageRef.current,
                localized,
              )
              speakCue(spoken, languageRef.current, voiceEnabledRef.current, {
                interrupt: true,
              })
              lastSpeechAtRef.current = now
              lastRepSpeechAtRef.current = now
              lastSpokenCodeRef.current = analysis.feedbackCode
              mistakeStreakCodeRef.current = ''
              mistakeStreakCountRef.current = 0
            } else if (analysis.feedbackCode !== 'good_posture') {
              if (analysis.feedbackCode === mistakeStreakCodeRef.current) {
                mistakeStreakCountRef.current += 1
              } else {
                mistakeStreakCodeRef.current = analysis.feedbackCode
                mistakeStreakCountRef.current = 1
              }

              const stableMistake =
                Boolean(analysis.feedbackUrgent) || mistakeStreakCountRef.current >= 3
              const cooldownMs =
                analysis.feedbackCode !== lastSpokenCodeRef.current ? 1200 : 3800
              const repAudioActive =
                isVoiceSpeaking() && now - lastRepSpeechAtRef.current < 2600

              if (
                stableMistake &&
                now >= startupMuteUntilRef.current &&
                !repAudioActive &&
                now - lastSpeechAtRef.current >= cooldownMs
              ) {
                speakCue(localized, languageRef.current, voiceEnabledRef.current, {
                  interrupt: !isVoiceSpeaking(),
                })
                lastSpeechAtRef.current = now
                lastSpokenCodeRef.current = analysis.feedbackCode
              }
            } else {
              mistakeStreakCodeRef.current = ''
              mistakeStreakCountRef.current = 0
            }
          }
        }
      }
    }

    rafIdRef.current = requestAnimationFrame(runPoseDetectionLoop)
  }, [])

  const handleEnableCamera = async () => {
    setError(null)
    setStatusBanner(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Webcam API is unavailable in this browser.')
      return
    }

    setModelLoading(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 360 }, facingMode: 'user' },
        audio: false,
      })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }

      if (!poseLandmarkerRef.current) {
        poseLandmarkerRef.current = await loadPoseLandmarker()
      }

      setCameraReady(true)
      setLocalizedCaption(
        'Camera and MediaPipe Pose ready. Select your exercise and click Start Workout.',
      )
      lastVideoTimeRef.current = -1
      rafIdRef.current = requestAnimationFrame(runPoseDetectionLoop)
    } catch (err) {
      stopCamera()
      setError(
        err instanceof Error
          ? `Could not initialize camera or pose model: ${err.message}`
          : 'Camera permission denied or pose model unavailable.',
      )
    } finally {
      setModelLoading(false)
    }
  }

  const handleSelectExercise = (slug: string) => {
    if (sessionStatus === 'in_progress' || sessionStatus === 'paused') return
    setSelectedSlug(slug)
    engineRef.current = createPoseEngine(slug)
  }

  const handleStartWorkout = async () => {
    if (!selectedExercise) return
    setError(null)
    setStatusBanner(null)
    engineRef.current = createPoseEngine(selectedExercise.slug)
    setElapsedSeconds(0)
    setAvgFormScore(0)
    setLiveAnalysis({
      state: selectedExercise.slug === 'pushup' ? 'up' : 'standing',
      primaryAngle: null,
      secondaryAngle: null,
      repCount: 0,
      currentFormScore: 100,
      feedbackCode: 'good_posture',
      feedbackMessage: 'Begin exercise in camera view.',
      bodyVisible: true,
      repCompleted: null,
    })

    try {
      const created = await startWorkoutSession(selectedExercise.slug)
      setActiveSessionId(created.id)
      setSessionStatus('in_progress')
      const cue = getLocalizedCue(languageCode, 'session_started', 'Workout started.')
      setLocalizedCaption(cue)
      const now = Date.now()
      startupMuteUntilRef.current = now + 2000
      lastSpeechAtRef.current = now
      lastSpokenCodeRef.current = 'session_started'
      mistakeStreakCodeRef.current = ''
      mistakeStreakCountRef.current = 0
      if (voiceEnabled) {
        void preloadWorkoutVoiceCues(languageCode)
      }
      speakCue(cue, languageCode, voiceEnabled, { interrupt: true })
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to start workout session.'))
    }
  }

  const handlePauseOrResume = async () => {
    if (!activeSessionId) return
    const nextStatus: SessionStatus =
      sessionStatus === 'in_progress' ? 'paused' : 'in_progress'
    setSessionStatus(nextStatus)
    const cueKey = nextStatus === 'paused' ? 'session_paused' : 'session_resumed'
    const cue = getLocalizedCue(languageCode, cueKey, nextStatus)
    setLocalizedCaption(cue)
    speakCue(cue, languageCode, voiceEnabled)

    try {
      await updateWorkoutSession(activeSessionId, {
        status: nextStatus,
        duration_seconds: elapsedSeconds,
        total_reps: engineRef.current.getCompletedReps().length,
        avg_form_score: engineRef.current.getAverageFormScore(),
        records: engineRef.current.getCompletedReps(),
      })
    } catch {
      // Non-fatal; final save persists full state
    }
  }

  const handleFinishWorkout = async (finalStatus: 'completed' | 'cancelled') => {
    if (!activeSessionId) return
    setError(null)
    const records = engineRef.current.getCompletedReps()
    const finalAvgScore = engineRef.current.getAverageFormScore()

    try {
      const saved = await updateWorkoutSession(activeSessionId, {
        status: finalStatus,
        duration_seconds: elapsedSeconds,
        total_reps: records.length,
        avg_form_score: finalAvgScore,
        records,
      })

      setSessionStatus('idle')
      setActiveSessionId(null)
      if (finalStatus === 'completed') {
        const cue = getLocalizedCue(
          languageCode,
          'session_completed',
          'Workout completed!',
        )
        setLocalizedCaption(cue)
        speakCue(cue, languageCode, voiceEnabled)
        setStatusBanner(
          `Saved ${saved.exercise_name}: ${saved.total_reps} reps in ${formatDuration(
            saved.duration_seconds,
          )}, avg form ${saved.avg_form_score}/100, est. ${saved.estimated_calories} kcal burned.`,
        )
        setSelectedSessionDetail(saved)
      } else {
        setStatusBanner('Workout session cancelled.')
      }

      const refreshedHistory = await fetchWorkoutSessions(15)
      setHistory(refreshedHistory)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to save workout session.'))
    }
  }

  const handleViewDetail = async (sessionId: number) => {
    setError(null)
    try {
      const detail = await fetchWorkoutSessionDetail(sessionId)
      setSelectedSessionDetail(detail)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load session rep details.'))
    }
  }

  const liveCalories = selectedExercise
    ? estimateMetCalories(selectedExercise.met_value, weightKg, elapsedSeconds)
    : 0

  useEffect(() => {
    voiceActionHandlerRef.current = (action: VoiceCommandAction) => {
      if (action === 'select_squat') {
        handleSelectExercise('squat')
        const cue = getLocalizedCue(languageCode, 'squat_selected', 'Squats selected.')
        setLocalizedCaption(cue)
        speakCue(cue, languageCode, voiceEnabled)
      } else if (action === 'select_pushup') {
        handleSelectExercise('pushup')
        const cue = getLocalizedCue(languageCode, 'pushup_selected', 'Push-ups selected.')
        setLocalizedCaption(cue)
        speakCue(cue, languageCode, voiceEnabled)
      } else if (action === 'start' && sessionStatus === 'idle') {
        if (cameraReady) {
          void handleStartWorkout()
        } else {
          const cue = getLocalizedCue(
            languageCode,
            'camera_required',
            'Please enable your camera before starting.',
          )
          setLocalizedCaption(cue)
          setStatusBanner(cue)
          speakCue(cue, languageCode, voiceEnabled)
        }
      } else if (action === 'pause' && sessionStatus === 'in_progress') {
        void handlePauseOrResume()
      } else if (action === 'resume' && sessionStatus === 'paused') {
        void handlePauseOrResume()
      } else if (action === 'finish' && sessionStatus !== 'idle') {
        void handleFinishWorkout('completed')
      } else if (action === 'cancel' && sessionStatus !== 'idle') {
        void handleFinishWorkout('cancelled')
      }
    }
  })

  const startCommandListenerForLanguage = useCallback((lang: string) => {
    voiceCmdSessionRef.current?.stop()
    voiceCmdSessionRef.current = null
    if (!isSpeechRecognitionSupported()) {
      setError(
        'Browser SpeechRecognition is not supported here. Use Chrome/Edge on localhost for hands-free voice commands; spoken TTS coaching still works.',
      )
      setVoiceCommandsActive(false)
      return
    }
    const listener = startVoiceCommandListener({
      languageCode: lang,
      onTranscript: (transcript, action) => {
        setLastVoiceTranscript(action ? `"${transcript}" → ${action}` : `"${transcript}"`)
        if (action) {
          voiceActionHandlerRef.current(action)
        }
      },
      onError: (msg) => {
        setError(msg)
        setVoiceCommandsActive(false)
      },
    })
    if (listener) {
      voiceCmdSessionRef.current = listener
      setVoiceCommandsActive(true)
    }
  }, [])

  const handleLanguageChange = (nextLang: string) => {
    setLanguageCode(nextLang)
    const cue = getLocalizedCue(
      nextLang,
      'language_selected',
      'Voice coaching language updated.',
    )
    setLocalizedCaption(cue)
    if (voiceEnabled) {
      void preloadWorkoutVoiceCues(nextLang)
    }
    speakCue(cue, nextLang, voiceEnabled, { interrupt: true })
    if (voiceCommandsActive) {
      startCommandListenerForLanguage(nextLang)
    }
  }

  const handleToggleVoice = () => {
    setVoiceEnabled((prev) => {
      const next = !prev
      if (!next) {
        stopSpeaking()
      }
      return next
    })
  }

  const handleToggleVoiceCommands = () => {
    setError(null)
    if (voiceCommandsActive) {
      voiceCmdSessionRef.current?.stop()
      voiceCmdSessionRef.current = null
      setVoiceCommandsActive(false)
      return
    }
    startCommandListenerForLanguage(languageCode)
  }

  if (loadingPage) {
    return (
      <div className="flex min-h-[45vh] items-center justify-center">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-sm">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
          <span className="text-sm font-medium text-slate-700">
            Loading AI Workout Tracker...
          </span>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            AI Webcam Workout Tracker
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            On-device MediaPipe 33-landmark pose detection, rep counting, form scoring,
            and voice coaching ({languageLabel}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={languageCode}
            onChange={(e) => handleLanguageChange(e.target.value)}
            aria-label="Coaching language"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleToggleVoice}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
              voiceEnabled
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            {voiceEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            Coach Voice: {voiceEnabled ? 'On' : 'Muted'}
          </button>

          <button
            type="button"
            onClick={handleToggleVoiceCommands}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
              voiceCommandsActive
                ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {voiceCommandsActive ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
            Voice Commands: {voiceCommandsActive ? 'Listening' : 'Off'}
          </button>
        </div>
      </div>

      {voiceCommandsActive && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-2 text-xs text-indigo-900">
          Listening in <strong>{languageLabel}</strong> —{' '}
          {REGIONAL_SAMPLE_COMMANDS[languageCode] ?? REGIONAL_SAMPLE_COMMANDS['en-IN']}.
          {lastVoiceTranscript && (
            <span className="ml-2 font-semibold">Last heard: {lastVoiceTranscript}</span>
          )}
        </div>
      )}

      {error && <Alert variant="error" message={error} />}
      {statusBanner && <Alert variant="success" message={statusBanner} />}

      {/* Privacy & Framing Notice */}
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <div className="space-y-1">
            <p className="font-semibold">
              Privacy-First Local Video Processing & Framing Guide
            </p>
            <p className="text-emerald-900/90">
              Your webcam stream stays strictly inside your browser for MediaPipe pose
              detection — no video frames are recorded, uploaded, or sent to Gemini.
              Position your camera sideways or at 45° with good lighting so your full
              body is visible. Form scores and MET calories are wellness estimates, not
              medical assessments.
            </p>
          </div>
        </div>
      </div>

      {/* Main Workspace: Webcam + Live HUD */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Camera Viewport */}
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {exercises.map((ex) => (
                <button
                  key={ex.slug}
                  type="button"
                  disabled={sessionStatus === 'in_progress' || sessionStatus === 'paused'}
                  onClick={() => handleSelectExercise(ex.slug)}
                  className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                    selectedSlug === ex.slug
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {ex.name} (MET {ex.met_value})
                </button>
              ))}
            </div>

            {!cameraReady ? (
              <button
                type="button"
                onClick={() => void handleEnableCamera()}
                disabled={modelLoading}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                <Camera className="h-4 w-4" />
                {modelLoading ? 'Loading Pose AI...' : 'Enable Camera'}
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                disabled={sessionStatus === 'in_progress' || sessionStatus === 'paused'}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <CameraOff className="h-4 w-4" />
                Stop Camera
              </button>
            )}
          </div>

          {/* Video + Skeleton Canvas Container */}
          <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-slate-900">
            <video
              ref={videoRef}
              playsInline
              muted
              className="h-full w-full -scale-x-100 object-cover"
            />
            <canvas
              ref={canvasRef}
              className="pointer-events-none absolute inset-0 h-full w-full -scale-x-100 object-cover"
            />
            {!cameraReady && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-slate-300">
                <Camera className="h-10 w-10 text-slate-400" />
                <p className="mt-3 text-sm font-medium">
                  Camera preview is off
                </p>
                <p className="mt-1 max-w-md text-xs text-slate-400">
                  {selectedExercise?.instructions}
                </p>
              </div>
            )}
            {cameraReady && (
              <div
                className={`absolute bottom-3 left-3 right-3 flex items-center justify-between rounded-xl px-4 py-2 text-xs backdrop-blur-sm ${
                  liveAnalysis.feedbackCode !== 'good_posture' &&
                  sessionStatus === 'in_progress'
                    ? 'border border-amber-400/70 bg-amber-950/85 text-amber-100'
                    : 'bg-slate-950/75 text-white'
                }`}
              >
                <span className="font-medium">{localizedCaption}</span>
                <span className="ml-3 shrink-0 rounded-md bg-white/15 px-2 py-0.5 font-mono uppercase">
                  {sessionStatus === 'idle' ? 'preview' : sessionStatus}
                </span>
              </div>
            )}
          </div>

          {/* Workout Controls */}
          <div className="flex flex-wrap items-center gap-3">
            {sessionStatus === 'idle' ? (
              <button
                type="button"
                onClick={() => void handleStartWorkout()}
                disabled={!cameraReady}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                Start Workout
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void handlePauseOrResume()}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-600"
                >
                  {sessionStatus === 'in_progress' ? (
                    <>
                      <Pause className="h-4 w-4" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" />
                      Resume
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handleFinishWorkout('completed')}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Finish & Save
                </button>
                <button
                  type="button"
                  onClick={() => void handleFinishWorkout('cancelled')}
                  className="inline-flex items-center gap-2 rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <XCircle className="h-4 w-4" />
                  Cancel
                </button>
              </>
            )}
          </div>
        </div>

        {/* Live Telemetry Side Panel */}
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>REPS</span>
                <Activity className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 text-3xl font-bold text-slate-900">
                {liveAnalysis.repCount}
              </p>
              <p className="mt-1 text-[11px] capitalize text-slate-500">
                Phase: {liveAnalysis.state}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>DURATION</span>
                <Clock className="h-4 w-4 text-indigo-600" />
              </div>
              <p className="mt-2 text-3xl font-bold text-slate-900">
                {formatDuration(elapsedSeconds)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">Active timer</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>FORM SCORE</span>
                <CheckCircle2 className="h-4 w-4 text-teal-600" />
              </div>
              <p className="mt-2 text-3xl font-bold text-slate-900">
                {liveAnalysis.repCount > 0
                  ? avgFormScore
                  : liveAnalysis.currentFormScore}
                <span className="text-sm font-medium text-slate-400"> / 100</span>
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {liveAnalysis.primaryAngle !== null
                  ? `Joint angle: ${liveAnalysis.primaryAngle}°`
                  : 'Waiting for pose'}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>EST. BURN</span>
                <Flame className="h-4 w-4 text-amber-600" />
              </div>
              <p className="mt-2 text-3xl font-bold text-slate-900">
                {liveCalories}
                <span className="text-sm font-medium text-slate-400"> kcal</span>
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                MET estimate ({weightKg ?? 65} kg)
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-900">
              Posture Feedback
            </h2>
            <p
              className={`mt-2 rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                liveAnalysis.feedbackCode === 'good_posture'
                  ? 'bg-emerald-50 text-emerald-800'
                  : liveAnalysis.bodyVisible
                    ? 'bg-amber-50 text-amber-800'
                    : 'bg-slate-100 text-slate-700'
              }`}
            >
              {liveAnalysis.feedbackMessage}
            </p>
            {selectedExercise && (
              <div className="mt-3 text-xs leading-relaxed text-slate-500">
                <span className="font-semibold text-slate-700">How to perform:</span>{' '}
                {selectedExercise.instructions}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Session History + Rep Breakdown */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
          <h2 className="text-base font-semibold text-slate-900">
            Workout Session History
          </h2>
          {history.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
              <Square className="mx-auto h-7 w-7 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-700">
                No workout sessions recorded yet
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Enable your camera, complete Squats or Push-ups, and click Finish &
                Save to store your first session.
              </p>
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-xs uppercase text-slate-500">
                    <th className="py-2.5 pr-4">Exercise</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4">Reps</th>
                    <th className="py-2.5 pr-4">Duration</th>
                    <th className="py-2.5 pr-4">Form</th>
                    <th className="py-2.5 pr-4">Est. Burn</th>
                    <th className="py-2.5 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.map((session) => (
                    <tr key={session.id}>
                      <td className="py-3 pr-4 font-medium text-slate-900">
                        <div>{session.exercise_name}</div>
                        <div className="text-xs text-slate-400">
                          {new Date(session.started_at).toLocaleString()}
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                            session.status === 'completed'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {session.status}
                        </span>
                      </td>
                      <td className="py-3 pr-4">{session.total_reps}</td>
                      <td className="py-3 pr-4">
                        {formatDuration(session.duration_seconds)}
                      </td>
                      <td className="py-3 pr-4">{session.avg_form_score}/100</td>
                      <td className="py-3 pr-4">{session.estimated_calories} kcal</td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void handleViewDetail(session.id)}
                          className="text-xs font-semibold text-emerald-700 hover:underline"
                        >
                          View Reps
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            Repetition Breakdown
          </h2>
          {!selectedSessionDetail ? (
            <p className="mt-3 text-xs text-slate-500">
              Select &ldquo;View Reps&rdquo; on any saved workout session to inspect
              per-repetition joint angles and form feedback.
            </p>
          ) : (
            <div className="mt-3 space-y-2.5">
              <p className="text-xs text-slate-500">
                Session #{selectedSessionDetail.id} ·{' '}
                {selectedSessionDetail.exercise_name} ({selectedSessionDetail.total_reps}{' '}
                reps)
              </p>
              {selectedSessionDetail.records.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No per-repetition telemetry saved for this session.
                </p>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {selectedSessionDetail.records.map((rec) => (
                    <div
                      key={rec.id}
                      className="rounded-xl bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div className="flex justify-between font-semibold text-slate-800">
                        <span>Rep #{rec.rep_number}</span>
                        <span>Score: {rec.form_score}/100</span>
                      </div>
                      <p className="mt-0.5 text-slate-500">
                        Angle range: {rec.min_angle}° – {rec.max_angle}° ·{' '}
                        {rec.feedback_message}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
