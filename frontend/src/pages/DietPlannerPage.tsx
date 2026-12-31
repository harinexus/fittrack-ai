import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  BookmarkCheck,
  CheckCircle2,
  ClipboardList,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { getApiErrorMessage } from '../api/client'
import {
  fetchDietPlans,
  generateDietPlan,
  replaceDietMeal,
  saveDietPlan,
} from '../api/diet'
import { createFoodLog } from '../api/food'
import { Alert } from '../components/common/Alert'
import { useAuth } from '../context/AuthContext'
import { DIET_LABELS, GOAL_LABELS, type GoalType } from '../types/auth'
import {
  REGIONAL_LABELS,
  type DietPlan,
  type DietPlanMeal,
  type RegionalFocus,
} from '../types/diet'
import { MEAL_LABELS, type MealCategory } from '../types/food'

export function DietPlannerPage() {
  const { user } = useAuth()
  const profile = user?.profile
  const goal = user?.active_goal

  const [regionalFocus, setRegionalFocus] = useState<RegionalFocus>('south_indian')
  const [availableNote, setAvailableNote] = useState('')

  const [activePlan, setActivePlan] = useState<DietPlan | null>(null)
  const [plansHistory, setPlansHistory] = useState<DietPlan[]>([])
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [swappingMealId, setSwappingMealId] = useState<number | null>(null)
  const [loggingMealId, setLoggingMealId] = useState<number | null>(null)

  const [error, setError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const loadPlans = useCallback(async () => {
    setError(null)
    try {
      const list = await fetchDietPlans(15)
      setPlansHistory(list)
      if (list.length > 0 && !activePlan) {
        setActivePlan(list[0])
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load previous diet plans.'))
    } finally {
      setLoading(false)
    }
  }, [activePlan])

  useEffect(() => {
    void loadPlans()
  }, [loadPlans])

  const handleGenerate = async (event?: FormEvent) => {
    event?.preventDefault()
    setError(null)
    setStatusMessage(null)
    setGenerating(true)

    try {
      const created = await generateDietPlan({
        regional_preference: regionalFocus,
        available_foods_note: availableNote.trim() || undefined,
        save_immediately: false,
      })
      setActivePlan(created)
      setPlansHistory((prev) => [created, ...prev])
      setStatusMessage(
        created.generation_source === 'gemini_validated'
          ? 'Generated Gemini AI meal plan and verified every item against your allergies & nutrition catalog.'
          : 'Generated safe meal plan using deterministic DB nutrition engine (configure GEMINI_API_KEY in backend/.env to enable Gemini suggestions).',
      )
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to generate diet plan.'))
    } finally {
      setGenerating(false)
    }
  }

  const handleSavePlan = async () => {
    if (!activePlan) return
    setError(null)
    try {
      const saved = await saveDietPlan(activePlan.id)
      setActivePlan(saved)
      setPlansHistory((prev) => prev.map((p) => (p.id === saved.id ? saved : p)))
      setStatusMessage('Diet plan saved to your history.')
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to save diet plan.'))
    }
  }

  const handleReplaceMeal = async (meal: DietPlanMeal) => {
    if (!activePlan) return
    setError(null)
    setStatusMessage(null)
    setSwappingMealId(meal.id)
    try {
      const updated = await replaceDietMeal(
        activePlan.id,
        meal.id,
        'User requested a different safe alternative',
      )
      setActivePlan(updated)
      setPlansHistory((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
      setStatusMessage(`Replaced "${meal.food_name}" in ${MEAL_LABELS[meal.meal_category]}.`)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to replace meal item.'))
    } finally {
      setSwappingMealId(null)
    }
  }

  const handleLogMealToDiary = async (meal: DietPlanMeal) => {
    setError(null)
    setStatusMessage(null)
    setLoggingMealId(meal.id)
    try {
      await createFoodLog({
        food_item_id: meal.food_item_id,
        meal_category: meal.meal_category,
        serving_quantity: meal.serving_quantity,
        input_method: 'diet_plan',
      })
      setStatusMessage(
        `Logged ${meal.serving_quantity} × ${meal.food_name} to today's ${MEAL_LABELS[meal.meal_category]} diary.`,
      )
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to log meal to diary.'))
    } finally {
      setLoggingMealId(null)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          AI Diet Planner
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Personalized meal suggestions validated against your allergies, dietary
          preferences, and PostgreSQL nutrition catalog.
        </p>
      </div>

      {error && <Alert variant="error" message={error} />}
      {statusMessage && <Alert variant="success" message={statusMessage} />}

      {/* Constraint Summary + Generator Form */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span>
              Constraints enforced:{' '}
              <strong>
                {profile ? DIET_LABELS[profile.dietary_preference] : 'Vegetarian'}
              </strong>{' '}
              · Target{' '}
              <strong>{goal?.daily_calorie_target ?? 2000} kcal</strong> (
              {goal ? GOAL_LABELS[goal.goal_type as GoalType] : 'General Fitness'}) ·
              Allergies excluded:{' '}
              <strong>
                {profile && profile.allergies.length > 0
                  ? profile.allergies.join(', ')
                  : 'None'}
              </strong>
            </span>
          </div>
        </div>

        <form
          onSubmit={(e) => void handleGenerate(e)}
          className="mt-4 grid gap-4 sm:grid-cols-3"
        >
          <div>
            <label
              htmlFor="regional-focus"
              className="block text-xs font-medium text-slate-600"
            >
              Regional Meal Style
            </label>
            <select
              id="regional-focus"
              value={regionalFocus}
              onChange={(e) => setRegionalFocus(e.target.value as RegionalFocus)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              {Object.entries(REGIONAL_LABELS).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="avail-note"
              className="block text-xs font-medium text-slate-600"
            >
              Available Foods / Notes (Optional)
            </label>
            <input
              id="avail-note"
              type="text"
              value={availableNote}
              onChange={(e) => setAvailableNote(e.target.value)}
              placeholder="e.g. Prefer Idli, Sambar, high-protein snacks"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={generating}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              {generating ? 'Generating Plan...' : 'Generate Diet Plan'}
            </button>
          </div>
        </form>
      </section>

      {/* Main View: Active Plan + Previous Plans */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
          {loading ? (
            <p className="text-sm text-slate-500">Loading diet plans...</p>
          ) : !activePlan ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
              <ClipboardList className="mx-auto h-9 w-9 text-slate-400" />
              <p className="mt-3 text-sm font-semibold text-slate-800">
                No diet plan generated yet
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Click &ldquo;Generate Diet Plan&rdquo; above to build an allergy-safe
                plan matched to your daily targets.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold text-slate-900">
                      {activePlan.title}
                    </h2>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                      {activePlan.generation_source === 'gemini_validated'
                        ? 'Gemini + DB Validated'
                        : 'Deterministic DB Plan'}
                    </span>
                  </div>
                  {activePlan.rationale && (
                    <p className="mt-1 text-xs text-slate-500">
                      {activePlan.rationale}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleGenerate()}
                    disabled={generating}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Regenerate
                  </button>
                  {activePlan.is_saved ? (
                    <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      Saved
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleSavePlan()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      <BookmarkCheck className="h-3.5 w-3.5" />
                      Save Plan
                    </button>
                  )}
                </div>
              </div>

              {/* Plan Totals */}
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3.5 text-xs sm:grid-cols-4">
                <div>
                  <span className="text-slate-500">Plan Calories</span>
                  <p className="mt-0.5 text-sm font-bold text-slate-900">
                    {activePlan.total_calories} / {activePlan.daily_calorie_target} kcal
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Protein</span>
                  <p className="mt-0.5 text-sm font-bold text-teal-700">
                    {activePlan.total_protein_g} g
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Carbs</span>
                  <p className="mt-0.5 text-sm font-bold text-amber-600">
                    {activePlan.total_carbs_g} g
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Fat</span>
                  <p className="mt-0.5 text-sm font-bold text-indigo-600">
                    {activePlan.total_fat_g} g
                  </p>
                </div>
              </div>

              {/* Meals by Category */}
              <div className="space-y-4">
                {(Object.keys(MEAL_LABELS) as MealCategory[]).map((slot) => {
                  const slotMeals = activePlan.meals.filter(
                    (m) => m.meal_category === slot,
                  )
                  return (
                    <div
                      key={slot}
                      className="rounded-xl border border-slate-200 p-4"
                    >
                      <h3 className="text-sm font-semibold text-slate-900">
                        {MEAL_LABELS[slot]}
                      </h3>
                      {slotMeals.length === 0 ? (
                        <p className="mt-2 text-xs text-slate-400">
                          No items in this slot.
                        </p>
                      ) : (
                        <ul className="mt-2.5 space-y-2.5">
                          {slotMeals.map((meal) => (
                            <li
                              key={meal.id}
                              className="flex flex-col justify-between gap-2 rounded-xl bg-slate-50 p-3 text-xs sm:flex-row sm:items-center"
                            >
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-slate-900">
                                    {meal.food_name}
                                  </span>
                                  {meal.is_estimate && (
                                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                                      Estimate
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 text-slate-600">
                                  {meal.serving_quantity} × {meal.serving_unit} ·{' '}
                                  <strong>{meal.calories} kcal</strong> (P {meal.protein_g}g ·
                                  C {meal.carbs_g}g · F {meal.fat_g}g)
                                </p>
                              </div>

                              <div className="flex shrink-0 items-center gap-2">
                                <button
                                  type="button"
                                  disabled={swappingMealId === meal.id}
                                  onClick={() => void handleReplaceMeal(meal)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                                >
                                  <RefreshCw className="h-3 w-3" />
                                  {swappingMealId === meal.id ? 'Swapping...' : 'Replace'}
                                </button>
                                <button
                                  type="button"
                                  disabled={loggingMealId === meal.id}
                                  onClick={() => void handleLogMealToDiary(meal)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  <Plus className="h-3 w-3" />
                                  {loggingMealId === meal.id ? 'Logging...' : 'Log'}
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )
                })}
              </div>

              <p className="text-xs text-slate-400">{activePlan.disclaimer}</p>
            </>
          )}
        </section>

        {/* Plan History Sidebar */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            Previous Plans
          </h2>
          {plansHistory.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">
              Generated and saved diet plans will appear here.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {plansHistory.map((plan) => (
                <li key={plan.id}>
                  <button
                    type="button"
                    onClick={() => setActivePlan(plan)}
                    className={`w-full rounded-xl border p-3 text-left text-xs transition-colors ${
                      activePlan?.id === plan.id
                        ? 'border-emerald-500 bg-emerald-50/50'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-slate-900">
                        {plan.title}
                      </span>
                      {plan.is_saved && (
                        <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                          Saved
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-slate-500">
                      {plan.total_calories} kcal · P {plan.total_protein_g}g ·{' '}
                      {new Date(plan.created_at).toLocaleDateString()}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
