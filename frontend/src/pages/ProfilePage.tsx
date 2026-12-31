import { useEffect, useState, type FormEvent } from 'react'
import { Calculator, KeyRound, Scale, Save } from 'lucide-react'
import { updatePassword } from '../api/auth'
import { getApiErrorMessage } from '../api/client'
import {
  calculateRecommendedGoal,
  createWeightLog,
  fetchWeightLogs,
  updateActiveGoal,
  updateUserProfile,
} from '../api/profile'
import { Alert } from '../components/common/Alert'
import { useAuth } from '../context/AuthContext'
import {
  ACTIVITY_LABELS,
  DIET_LABELS,
  GOAL_LABELS,
  LANGUAGE_OPTIONS,
  type ActivityLevel,
  type DietaryPreference,
  type GenderOption,
  type GoalType,
  type WeightLog,
} from '../types/auth'

export function ProfilePage() {
  const { user, refreshUser } = useAuth()
  const profile = user?.profile
  const activeGoal = user?.active_goal

  // Profile form state
  const [name, setName] = useState(profile?.name ?? '')
  const [age, setAge] = useState(profile?.age?.toString() ?? '')
  const [gender, setGender] = useState<GenderOption | ''>(profile?.gender ?? '')
  const [heightCm, setHeightCm] = useState(profile?.height_cm?.toString() ?? '')
  const [weightKg, setWeightKg] = useState(profile?.weight_kg?.toString() ?? '')
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>(
    profile?.activity_level ?? 'moderate',
  )
  const [dietaryPreference, setDietaryPreference] = useState<DietaryPreference>(
    profile?.dietary_preference ?? 'vegetarian',
  )
  const [allergiesText, setAllergiesText] = useState(
    profile?.allergies.join(', ') ?? '',
  )
  const [preferredLanguage, setPreferredLanguage] = useState(
    profile?.preferred_language ?? 'en-IN',
  )

  // Goal form state
  const [goalType, setGoalType] = useState<GoalType>(
    activeGoal?.goal_type ?? 'general_fitness',
  )
  const [dailyCalories, setDailyCalories] = useState(
    activeGoal?.daily_calorie_target.toString() ?? '2000',
  )
  const [dailyProtein, setDailyProtein] = useState(
    activeGoal?.daily_protein_g.toString() ?? '80',
  )
  const [dailyCarbs, setDailyCarbs] = useState(
    activeGoal?.daily_carbs_g.toString() ?? '240',
  )
  const [dailyFat, setDailyFat] = useState(
    activeGoal?.daily_fat_g.toString() ?? '60',
  )
  const [dailyWater, setDailyWater] = useState(
    activeGoal?.daily_water_ml.toString() ?? '2500',
  )
  const [workoutsPerWeek, setWorkoutsPerWeek] = useState(
    activeGoal?.target_workouts_per_week.toString() ?? '4',
  )
  const [recommendationNote, setRecommendationNote] = useState<string | null>(null)

  // Weight logs state
  const [weightLogs, setWeightLogs] = useState<WeightLog[]>([])
  const [newWeight, setNewWeight] = useState('')

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')

  // Feedback banners
  const [profileStatus, setProfileStatus] = useState<{
    variant: 'success' | 'error'
    message: string
  } | null>(null)
  const [goalStatus, setGoalStatus] = useState<{
    variant: 'success' | 'error'
    message: string
  } | null>(null)
  const [weightStatus, setWeightStatus] = useState<{
    variant: 'success' | 'error'
    message: string
  } | null>(null)
  const [passwordStatus, setPasswordStatus] = useState<{
    variant: 'success' | 'error'
    message: string
  } | null>(null)

  const [savingProfile, setSavingProfile] = useState(false)
  const [savingGoal, setSavingGoal] = useState(false)
  const [calculatingGoal, setCalculatingGoal] = useState(false)
  const [savingWeight, setSavingWeight] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)

  useEffect(() => {
    if (!profile) return
    setName(profile.name)
    setAge(profile.age?.toString() ?? '')
    setGender(profile.gender ?? '')
    setHeightCm(profile.height_cm?.toString() ?? '')
    setWeightKg(profile.weight_kg?.toString() ?? '')
    setActivityLevel(profile.activity_level)
    setDietaryPreference(profile.dietary_preference)
    setAllergiesText(profile.allergies.join(', '))
    setPreferredLanguage(profile.preferred_language)
  }, [profile])

  useEffect(() => {
    if (!activeGoal) return
    setGoalType(activeGoal.goal_type)
    setDailyCalories(activeGoal.daily_calorie_target.toString())
    setDailyProtein(activeGoal.daily_protein_g.toString())
    setDailyCarbs(activeGoal.daily_carbs_g.toString())
    setDailyFat(activeGoal.daily_fat_g.toString())
    setDailyWater(activeGoal.daily_water_ml.toString())
    setWorkoutsPerWeek(activeGoal.target_workouts_per_week.toString())
  }, [activeGoal])

  const loadWeightHistory = async () => {
    try {
      const logs = await fetchWeightLogs(15)
      setWeightLogs(logs)
    } catch {
      // Weight history panel remains empty on fetch failure
    }
  }

  useEffect(() => {
    void loadWeightHistory()
  }, [])

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault()
    setProfileStatus(null)
    setSavingProfile(true)
    const allergies = allergiesText
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)

    try {
      await updateUserProfile({
        name,
        age: age ? Number(age) : null,
        gender: gender || null,
        height_cm: heightCm ? Number(heightCm) : null,
        weight_kg: weightKg ? Number(weightKg) : null,
        activity_level: activityLevel,
        dietary_preference: dietaryPreference,
        allergies,
        preferred_language: preferredLanguage,
      })
      await refreshUser()
      await loadWeightHistory()
      setProfileStatus({
        variant: 'success',
        message: 'Profile details updated in PostgreSQL.',
      })
    } catch (err) {
      setProfileStatus({
        variant: 'error',
        message: getApiErrorMessage(err, 'Failed to update profile.'),
      })
    } finally {
      setSavingProfile(false)
    }
  }

  const handleCalculateTargets = async () => {
    setGoalStatus(null)
    setCalculatingGoal(true)
    try {
      const suggestion = await calculateRecommendedGoal(
        goalType,
        Number(workoutsPerWeek) || 4,
        false,
      )
      setDailyCalories(suggestion.daily_calorie_target.toString())
      setDailyProtein(suggestion.daily_protein_g.toString())
      setDailyCarbs(suggestion.daily_carbs_g.toString())
      setDailyFat(suggestion.daily_fat_g.toString())
      setDailyWater(suggestion.daily_water_ml.toString())
      setRecommendationNote(suggestion.note)
    } catch (err) {
      setGoalStatus({
        variant: 'error',
        message: getApiErrorMessage(err, 'Unable to compute suggested targets.'),
      })
    } finally {
      setCalculatingGoal(false)
    }
  }

  const handleSaveGoal = async (e: FormEvent) => {
    e.preventDefault()
    setGoalStatus(null)
    setSavingGoal(true)
    try {
      await updateActiveGoal({
        goal_type: goalType,
        daily_calorie_target: Number(dailyCalories),
        daily_protein_g: Number(dailyProtein),
        daily_carbs_g: Number(dailyCarbs),
        daily_fat_g: Number(dailyFat),
        daily_water_ml: Number(dailyWater),
        target_workouts_per_week: Number(workoutsPerWeek),
      })
      await refreshUser()
      setGoalStatus({
        variant: 'success',
        message: 'Active fitness and nutrition goal saved.',
      })
    } catch (err) {
      setGoalStatus({
        variant: 'error',
        message: getApiErrorMessage(err, 'Failed to save goal targets.'),
      })
    } finally {
      setSavingGoal(false)
    }
  }

  const handleAddWeight = async (e: FormEvent) => {
    e.preventDefault()
    if (!newWeight) return
    setWeightStatus(null)
    setSavingWeight(true)
    try {
      await createWeightLog(Number(newWeight))
      setNewWeight('')
      await refreshUser()
      await loadWeightHistory()
      setWeightStatus({
        variant: 'success',
        message: 'Weight check-in logged.',
      })
    } catch (err) {
      setWeightStatus({
        variant: 'error',
        message: getApiErrorMessage(err, 'Failed to log weight.'),
      })
    } finally {
      setSavingWeight(false)
    }
  }

  const handleUpdatePassword = async (e: FormEvent) => {
    e.preventDefault()
    setPasswordStatus(null)
    setSavingPassword(true)
    try {
      const res = await updatePassword(currentPassword, newPassword)
      setCurrentPassword('')
      setNewPassword('')
      setPasswordStatus({ variant: 'success', message: res.message })
    } catch (err) {
      setPasswordStatus({
        variant: 'error',
        message: getApiErrorMessage(err, 'Failed to update password.'),
      })
    } finally {
      setSavingPassword(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Profile, Goals & Security
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage your physical metrics, dietary restrictions, safe daily targets, and
          account password.
        </p>
      </div>

      {/* Personal Details */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Personal Profile</h2>
        {profileStatus && (
          <div className="mt-4">
            <Alert variant={profileStatus.variant} message={profileStatus.message} />
          </div>
        )}
        <form onSubmit={(e) => void handleSaveProfile(e)} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label htmlFor="p-name" className="block text-xs font-medium text-slate-600">
                Full Name
              </label>
              <input
                id="p-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="p-age" className="block text-xs font-medium text-slate-600">
                Age
              </label>
              <input
                id="p-age"
                type="number"
                min={13}
                max={120}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="p-gender" className="block text-xs font-medium text-slate-600">
                Gender (Optional)
              </label>
              <select
                id="p-gender"
                value={gender}
                onChange={(e) => setGender(e.target.value as GenderOption | '')}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                <option value="">Prefer not to say</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div>
              <label htmlFor="p-height" className="block text-xs font-medium text-slate-600">
                Height (cm)
              </label>
              <input
                id="p-height"
                type="number"
                step="0.5"
                min={80}
                max={260}
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="p-weight" className="block text-xs font-medium text-slate-600">
                Weight (kg)
              </label>
              <input
                id="p-weight"
                type="number"
                step="0.1"
                min={25}
                max={350}
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="p-lang" className="block text-xs font-medium text-slate-600">
                Voice Coaching Language
              </label>
              <select
                id="p-lang"
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="p-activity" className="block text-xs font-medium text-slate-600">
                Activity Level
              </label>
              <select
                id="p-activity"
                value={activityLevel}
                onChange={(e) => setActivityLevel(e.target.value as ActivityLevel)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                {Object.entries(ACTIVITY_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="p-diet" className="block text-xs font-medium text-slate-600">
                Dietary Preference
              </label>
              <select
                id="p-diet"
                value={dietaryPreference}
                onChange={(e) =>
                  setDietaryPreference(e.target.value as DietaryPreference)
                }
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                {Object.entries(DIET_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="p-allergies" className="block text-xs font-medium text-slate-600">
                Food Allergies (comma-separated)
              </label>
              <input
                id="p-allergies"
                type="text"
                value={allergiesText}
                onChange={(e) => setAllergiesText(e.target.value)}
                placeholder="peanuts, dairy"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {savingProfile ? 'Saving...' : 'Save Profile'}
          </button>
        </form>
      </section>

      {/* Fitness & Nutrition Goals */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Fitness & Nutrition Targets
            </h2>
            <p className="text-xs text-slate-500">
              Safe calorie floors (≥1200 kcal; ≥1500 kcal for male profiles) are
              enforced by the backend.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCalculateTargets()}
            disabled={calculatingGoal}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-600 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-60"
          >
            <Calculator className="h-4 w-4" />
            {calculatingGoal ? 'Calculating...' : 'Recalculate From Profile'}
          </button>
        </div>

        {goalStatus && (
          <div className="mt-4">
            <Alert variant={goalStatus.variant} message={goalStatus.message} />
          </div>
        )}
        {recommendationNote && (
          <div className="mt-4">
            <Alert variant="info" message={recommendationNote} />
          </div>
        )}

        <form onSubmit={(e) => void handleSaveGoal(e)} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="g-type" className="block text-xs font-medium text-slate-600">
                Fitness Goal
              </label>
              <select
                id="g-type"
                value={goalType}
                onChange={(e) => setGoalType(e.target.value as GoalType)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                {Object.entries(GOAL_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="g-cal" className="block text-xs font-medium text-slate-600">
                Daily Calories (kcal)
              </label>
              <input
                id="g-cal"
                type="number"
                min={1200}
                max={6000}
                required
                value={dailyCalories}
                onChange={(e) => setDailyCalories(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="g-prot" className="block text-xs font-medium text-slate-600">
                Protein (g)
              </label>
              <input
                id="g-prot"
                type="number"
                min={30}
                max={400}
                required
                value={dailyProtein}
                onChange={(e) => setDailyProtein(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="g-carbs" className="block text-xs font-medium text-slate-600">
                Carbs (g)
              </label>
              <input
                id="g-carbs"
                type="number"
                min={30}
                max={800}
                required
                value={dailyCarbs}
                onChange={(e) => setDailyCarbs(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="g-fat" className="block text-xs font-medium text-slate-600">
                Fat (g)
              </label>
              <input
                id="g-fat"
                type="number"
                min={20}
                max={250}
                required
                value={dailyFat}
                onChange={(e) => setDailyFat(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="g-water" className="block text-xs font-medium text-slate-600">
                Water Target (ml)
              </label>
              <input
                id="g-water"
                type="number"
                min={500}
                max={8000}
                step={50}
                required
                value={dailyWater}
                onChange={(e) => setDailyWater(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="g-workouts" className="block text-xs font-medium text-slate-600">
                Workouts / Week
              </label>
              <input
                id="g-workouts"
                type="number"
                min={1}
                max={14}
                required
                value={workoutsPerWeek}
                onChange={(e) => setWorkoutsPerWeek(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingGoal}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {savingGoal ? 'Saving...' : 'Save Active Goal'}
          </button>
        </form>
      </section>

      {/* Weight History + Password Update */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2">
            <Scale className="h-5 w-5 text-indigo-600" />
            <h2 className="text-lg font-semibold text-slate-900">Weight Check-Ins</h2>
          </div>

          {weightStatus && (
            <div className="mt-3">
              <Alert variant={weightStatus.variant} message={weightStatus.message} />
            </div>
          )}

          <form onSubmit={(e) => void handleAddWeight(e)} className="mt-4 flex gap-3">
            <input
              type="number"
              step="0.1"
              min={25}
              max={350}
              required
              value={newWeight}
              onChange={(e) => setNewWeight(e.target.value)}
              placeholder="Enter weight (kg)"
              className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={savingWeight}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {savingWeight ? 'Logging...' : 'Log Weight'}
            </button>
          </form>

          <div className="mt-4 space-y-2">
            {weightLogs.length === 0 ? (
              <p className="text-xs text-slate-500">No weight check-ins recorded yet.</p>
            ) : (
              weightLogs.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2 text-sm"
                >
                  <span className="font-semibold text-slate-800">
                    {entry.weight_kg} kg
                  </span>
                  <span className="text-xs text-slate-500">
                    {new Date(entry.recorded_at).toLocaleString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-slate-700" />
            <h2 className="text-lg font-semibold text-slate-900">Change Password</h2>
          </div>

          {passwordStatus && (
            <div className="mt-3">
              <Alert variant={passwordStatus.variant} message={passwordStatus.message} />
            </div>
          )}

          <form onSubmit={(e) => void handleUpdatePassword(e)} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="curr-pw"
                className="block text-xs font-medium text-slate-600"
              >
                Current Password
              </label>
              <input
                id="curr-pw"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="new-pw"
                className="block text-xs font-medium text-slate-600"
              >
                New Password (min 8 chars)
              </label>
              <input
                id="new-pw"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={savingPassword}
              className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {savingPassword ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </section>
      </div>
    </div>
  )
}
