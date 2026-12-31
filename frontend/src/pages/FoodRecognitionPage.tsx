import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ScanSearch,
  Search,
  Upload,
  X,
} from 'lucide-react'
import { getApiErrorMessage } from '../api/client'
import { createFoodLog, searchFoods } from '../api/food'
import { analyzeFoodImage } from '../api/recognition'
import { Alert } from '../components/common/Alert'
import { MEAL_LABELS, type FoodItem, type MealCategory } from '../types/food'
import type { FoodRecognitionResult } from '../types/recognition'

export function FoodRecognitionPage() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  // Camera snapshot state
  const [cameraActive, setCameraActive] = useState(false)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)

  // Recognition & correction state
  const [analyzing, setAnalyzing] = useState(false)
  const [result, setResult] = useState<FoodRecognitionResult | null>(null)
  const [confirmedFood, setConfirmedFood] = useState<FoodItem | null>(null)

  // Correction catalog search
  const [overrideQuery, setOverrideQuery] = useState('')
  const [overrideResults, setOverrideResults] = useState<FoodItem[]>([])

  // Logging form
  const [mealCategory, setMealCategory] = useState<MealCategory>('lunch')
  const [servingQuantity, setServingQuantity] = useState('1')
  const [savingLog, setSavingLog] = useState(false)

  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setCameraActive(false)
  }, [])

  useEffect(() => {
    return () => {
      stopCamera()
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl)
      }
    }
  }, [previewUrl, stopCamera])

  useEffect(() => {
    if (!result) return
    const timer = window.setTimeout(async () => {
      try {
        const list = await searchFoods({ q: overrideQuery, limit: 12 })
        setOverrideResults(list)
      } catch {
        // Non-blocking search
      }
    }, 150)
    return () => window.clearTimeout(timer)
  }, [overrideQuery, result])

  const setImageFile = (file: File) => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
    }
    setSelectedFile(file)
    setPreviewUrl(URL.createObjectURL(file))
    setResult(null)
    setConfirmedFood(null)
    setSuccessMsg(null)
    setError(null)
  }

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) {
      stopCamera()
      setImageFile(file)
    }
  }

  const handleOpenCamera = async () => {
    setError(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Webcam capture is unavailable in this browser.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      })
      streamRef.current = stream
      setCameraActive(true)
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          void videoRef.current.play()
        }
      }, 60)
    } catch (err) {
      setError(
        err instanceof Error ? `Camera error: ${err.message}` : 'Camera access denied.',
      )
    }
  }

  const handleCaptureSnapshot = () => {
    const video = videoRef.current
    if (!video) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth || 640
    canvas.height = video.videoHeight || 480
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob(
      (blob) => {
        if (!blob) return
        const captured = new File([blob], 'captured_meal.jpg', {
          type: 'image/jpeg',
        })
        stopCamera()
        setImageFile(captured)
      },
      'image/jpeg',
      0.9,
    )
  }

  const handleAnalyze = async () => {
    if (!selectedFile) return
    setError(null)
    setSuccessMsg(null)
    setAnalyzing(true)
    try {
      const res = await analyzeFoodImage(selectedFile)
      setResult(res)
      const firstMatch = res.candidates.find((c) => c.matched_food !== null)?.matched_food
      if (res.vision_available && firstMatch) {
        setConfirmedFood(firstMatch)
      } else {
        setConfirmedFood(null)
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to analyze food photo.'))
    } finally {
      setAnalyzing(false)
    }
  }

  const handleSaveToDiary = async (event: FormEvent) => {
    event.preventDefault()
    if (!confirmedFood) return
    setError(null)
    setSuccessMsg(null)
    setSavingLog(true)

    const qty = Number(servingQuantity) || 1
    try {
      const saved = await createFoodLog({
        food_item_id: confirmedFood.id,
        meal_category: mealCategory,
        serving_quantity: qty,
        input_method: 'image_assisted',
        is_estimate: true,
        notes: 'Logged via Food Recognition confirmation workflow.',
      })
      setSuccessMsg(
        `Saved ${saved.serving_quantity} × ${saved.food_name} (${saved.calories} kcal est.) to ${MEAL_LABELS[mealCategory]}.`,
      )
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to save confirmed food entry.'))
    } finally {
      setSavingLog(false)
    }
  }

  const qtyMultiplier = Number(servingQuantity) || 0

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Food Image Recognition
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Upload or capture a meal photo, confirm or correct the predicted Indian/general
          dish, choose serving size, and log estimated nutrition.
        </p>
      </div>

      {error && <Alert variant="error" message={error} />}
      {successMsg && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <span>{successMsg}</span>
          <Link to="/food-diary" className="font-semibold underline">
            View in Food Diary
          </Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Upload / Capture Panel */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            1. Upload or Capture Food Photo
          </h2>

          <div className="flex flex-wrap gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800">
              <Upload className="h-4 w-4" />
              Upload Photo
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            {!cameraActive ? (
              <button
                type="button"
                onClick={() => void handleOpenCamera()}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Camera className="h-4 w-4" />
                Use Camera
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex items-center gap-2 rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-50"
              >
                <X className="h-4 w-4" />
                Close Camera
              </button>
            )}
          </div>

          {cameraActive && (
            <div className="space-y-3">
              <video
                ref={videoRef}
                playsInline
                muted
                className="aspect-video w-full rounded-xl bg-slate-900 object-cover"
              />
              <button
                type="button"
                onClick={handleCaptureSnapshot}
                className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                Capture Meal Snapshot
              </button>
            </div>
          )}

          {!cameraActive && previewUrl && (
            <div className="space-y-3">
              <img
                src={previewUrl}
                alt="Selected meal preview"
                className="max-h-72 w-full rounded-xl border border-slate-200 object-contain bg-slate-50"
              />
              <button
                type="button"
                disabled={analyzing}
                onClick={() => void handleAnalyze()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                <ScanSearch className="h-4 w-4" />
                {analyzing ? 'Analyzing Image...' : 'Identify Food Item'}
              </button>
            </div>
          )}

          {!cameraActive && !previewUrl && (
            <div className="flex h-56 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
              <ScanSearch className="h-9 w-9 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-700">
                No food image selected yet
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Supports JPEG, PNG, and WebP photos (Idli, Dosa, Pongal, Chapati, Rice,
                fruits, snacks, and more).
              </p>
            </div>
          )}
        </section>

        {/* Prediction Confirmation & Nutrition Estimation Panel */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            2. Confirm Prediction &amp; Serving Size
          </h2>

          {!result ? (
            <div className="flex h-56 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
              <p className="text-sm font-medium text-slate-700">
                Upload or capture a meal photo first
              </p>
              <p className="mt-1 text-xs text-slate-500">
                FitTrack AI checks image quality, identifies candidate dishes, and matches
                verified nutrition records for your confirmation.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Estimate Disclaimer */}
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div>
                    <p className="font-semibold">
                      {result.vision_available
                        ? `Predicted: ${result.predicted_label}`
                        : 'Manual Dish Selection Needed'}
                    </p>
                    <p className="mt-0.5">{result.message}</p>
                    <p className="mt-1 font-medium">{result.estimate_disclaimer}</p>
                  </div>
                </div>
              </div>

              {/* OpenCV Quality Info */}
              <div className="rounded-xl bg-slate-50 px-3.5 py-2 text-[11px] text-slate-600">
                Image check: {result.quality.width}×{result.quality.height}px · Brightness{' '}
                {result.quality.mean_brightness} · Sharpness {result.quality.sharpness_score}
                {result.quality.warnings.length > 0 && (
                  <p className="mt-1 text-amber-700">
                    {result.quality.warnings.join(' ')}
                  </p>
                )}
              </div>

              {/* Candidate Matches */}
              <div>
                <p className="mb-2 text-xs font-semibold uppercase text-slate-500">
                  Candidate Matches (Click to Select)
                </p>
                <div className="space-y-2">
                  {result.candidates.map((cand, idx) => (
                    <div
                      key={`${cand.predicted_name}-${idx}`}
                      className={`flex items-center justify-between rounded-xl border p-3 text-xs ${
                        confirmedFood && cand.matched_food?.id === confirmedFood.id
                          ? 'border-emerald-500 bg-emerald-50/50'
                          : 'border-slate-200'
                      }`}
                    >
                      <div className="pr-3">
                        <p className="font-semibold text-slate-900">
                          {cand.predicted_name}
                        </p>
                        <p className="text-slate-500">{cand.confidence_note}</p>
                        {cand.matched_food && (
                          <p className="mt-0.5 text-slate-600">
                            DB match: {cand.matched_food.name} ({cand.matched_food.calories_per_serving}{' '}
                            kcal / {cand.matched_food.serving_unit})
                          </p>
                        )}
                      </div>
                      {cand.matched_food && (
                        <button
                          type="button"
                          onClick={() => setConfirmedFood(cand.matched_food)}
                          className="shrink-0 rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
                        >
                          Select
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Manual Override Search */}
              <div className="border-t border-slate-100 pt-3">
                <label className="block text-xs font-medium text-slate-600">
                  Correct Prediction (Search Nutrition Database)
                </label>
                <div className="relative mt-1">
                  <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={overrideQuery}
                    onChange={(e) => setOverrideQuery(e.target.value)}
                    placeholder="Search Idli, Dosa, Pongal, Appam, Rice..."
                    className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-8 text-xs focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                {overrideResults.length > 0 && overrideQuery.trim() && (
                  <div className="mt-2 max-h-32 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2">
                    {overrideResults.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setConfirmedFood(item)
                          setOverrideQuery('')
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-left text-xs hover:bg-slate-100"
                      >
                        <span className="font-medium text-slate-800">{item.name}</span>
                        <span className="text-slate-500">
                          {item.calories_per_serving} kcal
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Confirm Serving & Log */}
              {confirmedFood && (
                <form
                  onSubmit={(e) => void handleSaveToDiary(e)}
                  className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Confirmed: {confirmedFood.name}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600">
                        Serving Quantity (× {confirmedFood.serving_unit})
                      </label>
                      <input
                        type="number"
                        step="0.25"
                        min={0.25}
                        max={20}
                        required
                        value={servingQuantity}
                        onChange={(e) => setServingQuantity(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600">
                        Meal Category
                      </label>
                      <select
                        value={mealCategory}
                        onChange={(e) =>
                          setMealCategory(e.target.value as MealCategory)
                        }
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      >
                        {Object.entries(MEAL_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <p className="text-xs text-slate-700">
                    Estimated Nutrition:{' '}
                    <strong>
                      {(confirmedFood.calories_per_serving * qtyMultiplier).toFixed(1)}{' '}
                      kcal
                    </strong>{' '}
                    · P {(confirmedFood.protein_g * qtyMultiplier).toFixed(1)}g · C{' '}
                    {(confirmedFood.carbs_g * qtyMultiplier).toFixed(1)}g · F{' '}
                    {(confirmedFood.fat_g * qtyMultiplier).toFixed(1)}g
                  </p>

                  <button
                    type="submit"
                    disabled={savingLog}
                    className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {savingLog ? 'Saving Entry...' : 'Confirm & Save to Food Diary'}
                  </button>
                </form>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
