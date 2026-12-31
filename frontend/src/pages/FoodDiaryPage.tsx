import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  Calendar,
  Check,
  Edit3,
  PlusCircle,
  Search,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react'
import { getApiErrorMessage } from '../api/client'
import {
  createCustomFood,
  createFoodLog,
  deleteFoodLog,
  fetchDailyFoodDiary,
  searchFoods,
  updateFoodLog,
} from '../api/food'
import { Alert } from '../components/common/Alert'
import {
  MEAL_LABELS,
  type DailyFoodDiary,
  type FoodItem,
  type FoodLog,
  type MealCategory,
} from '../types/food'

const CATEGORY_OPTIONS = [
  { value: 'all', label: 'All Foods' },
  { value: 'south_indian', label: 'South Indian' },
  { value: 'north_indian', label: 'North Indian' },
  { value: 'staple', label: 'Staples' },
  { value: 'protein', label: 'Proteins' },
  { value: 'fruit', label: 'Fruits' },
  { value: 'vegetable', label: 'Vegetables' },
  { value: 'snack', label: 'Snacks' },
  { value: 'beverage', label: 'Beverages' },
]

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10)
}

export function FoodDiaryPage() {
  const [selectedDate, setSelectedDate] = useState<string>(getTodayIsoDate())
  const [diary, setDiary] = useState<DailyFoodDiary | null>(null)
  const [foods, setFoods] = useState<FoodItem[]>([])

  // Search filters
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [respectConstraints, setRespectConstraints] = useState(false)

  // Selected food log form state
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null)
  const [mealCategory, setMealCategory] = useState<MealCategory>('breakfast')
  const [servingQuantity, setServingQuantity] = useState('1')
  const [logNotes, setLogNotes] = useState('')

  // Manual / Custom food mode
  const [showCustomMode, setShowCustomMode] = useState(false)
  const [customName, setCustomName] = useState('')
  const [customUnit, setCustomUnit] = useState('1 serving')
  const [customGrams, setCustomGrams] = useState('150')
  const [customCalories, setCustomCalories] = useState('')
  const [customProtein, setCustomProtein] = useState('0')
  const [customCarbs, setCustomCarbs] = useState('0')
  const [customFat, setCustomFat] = useState('0')
  const [saveToCatalog, setSaveToCatalog] = useState(true)

  // Inline editing state
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editQuantity, setEditQuantity] = useState('1')
  const [editMealCategory, setEditMealCategory] = useState<MealCategory>('breakfast')

  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const loadDiary = useCallback(async () => {
    try {
      const data = await fetchDailyFoodDiary(selectedDate)
      setDiary(data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load food diary.'))
    } finally {
      setLoading(false)
    }
  }, [selectedDate])

  const loadCatalog = useCallback(async () => {
    try {
      const results = await searchFoods({
        q: searchQuery,
        category: categoryFilter,
        respectProfileConstraints: respectConstraints,
      })
      setFoods(results)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to search nutrition database.'))
    }
  }, [searchQuery, categoryFilter, respectConstraints])

  useEffect(() => {
    void loadDiary()
  }, [loadDiary])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCatalog()
    }, 150)
    return () => window.clearTimeout(timer)
  }, [loadCatalog])

  const handleLogSelectedFood = async (event: FormEvent) => {
    event.preventDefault()
    if (!selectedFood) return
    setError(null)
    setStatusMessage(null)
    setSubmitting(true)

    const qty = Number(servingQuantity) || 1
    const loggedAtIso = `${selectedDate}T12:00:00Z`

    try {
      await createFoodLog({
        food_item_id: selectedFood.id,
        meal_category: mealCategory,
        serving_quantity: qty,
        notes: logNotes.trim() || null,
        logged_at: selectedDate === getTodayIsoDate() ? null : loggedAtIso,
      })
      setStatusMessage(
        `Logged ${qty} × ${selectedFood.name} to ${MEAL_LABELS[mealCategory]}.`,
      )
      setLogNotes('')
      await loadDiary()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to log food item.'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleLogCustomFood = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setStatusMessage(null)
    setSubmitting(true)

    const loggedAtIso = `${selectedDate}T12:00:00Z`
    const cal = Number(customCalories) || 0
    const prot = Number(customProtein) || 0
    const carbs = Number(customCarbs) || 0
    const fat = Number(customFat) || 0

    try {
      if (saveToCatalog) {
        const createdFood = await createCustomFood({
          name: customName,
          regional_category: 'custom',
          serving_unit: customUnit,
          serving_grams: Number(customGrams) || 100,
          calories_per_serving: cal,
          protein_g: prot,
          carbs_g: carbs,
          fat_g: fat,
          dietary_tags: ['vegetarian', 'eggetarian', 'non_vegetarian'],
          allergen_flags: [],
        })
        await createFoodLog({
          food_item_id: createdFood.id,
          meal_category: mealCategory,
          serving_quantity: 1,
          logged_at: selectedDate === getTodayIsoDate() ? null : loggedAtIso,
        })
        await loadCatalog()
      } else {
        await createFoodLog({
          food_name: customName,
          serving_unit: customUnit,
          serving_quantity: 1,
          meal_category: mealCategory,
          calories: cal,
          protein_g: prot,
          carbs_g: carbs,
          fat_g: fat,
          is_estimate: true,
          logged_at: selectedDate === getTodayIsoDate() ? null : loggedAtIso,
        })
      }
      setCustomName('')
      setCustomCalories('')
      setShowCustomMode(false)
      setStatusMessage(`Added "${customName}" to ${MEAL_LABELS[mealCategory]}.`)
      await loadDiary()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to add custom meal entry.'))
    } finally {
      setSubmitting(false)
    }
  }

  const startEditing = (entry: FoodLog) => {
    setEditingId(entry.id)
    setEditQuantity(String(entry.serving_quantity))
    setEditMealCategory(entry.meal_category)
  }

  const handleSaveEdit = async (logId: number) => {
    setError(null)
    try {
      await updateFoodLog(logId, {
        serving_quantity: Number(editQuantity) || 1,
        meal_category: editMealCategory,
      })
      setEditingId(null)
      setStatusMessage('Food log updated.')
      await loadDiary()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to update food log.'))
    }
  }

  const handleDeleteEntry = async (logId: number) => {
    setError(null)
    try {
      await deleteFoodLog(logId)
      setStatusMessage('Food log deleted.')
      await loadDiary()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to delete food log.'))
    }
  }

  const previewMultiplier = Number(servingQuantity) || 0

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Food Diary & Nutrition Catalog
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Search Indian & South Indian dishes, scale serving quantities, and manage
            daily meal records.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 shadow-sm">
          <Calendar className="h-4 w-4 text-slate-500" />
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            aria-label="Select diary date"
            className="text-sm font-medium text-slate-800 focus:outline-none"
          />
        </div>
      </div>

      {error && <Alert variant="error" message={error} />}
      {statusMessage && <Alert variant="success" message={statusMessage} />}

      {/* Daily Nutrition Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">
            Total Calories ({diary?.summary_date ?? selectedDate})
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {diary?.total_calories ?? 0} kcal
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">Protein</p>
          <p className="mt-2 text-2xl font-bold text-teal-700">
            {diary?.total_protein_g ?? 0} g
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">Carbohydrates</p>
          <p className="mt-2 text-2xl font-bold text-amber-600">
            {diary?.total_carbs_g ?? 0} g
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">Fat</p>
          <p className="mt-2 text-2xl font-bold text-indigo-600">
            {diary?.total_fat_g ?? 0} g
          </p>
        </div>
      </div>

      {/* Main Split: Search Catalog + Log Form */}
      <div className="grid gap-6 lg:grid-cols-5">
        {/* Searchable Nutrition Catalog */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">
              Search Nutrition Database
            </h2>
            <button
              type="button"
              onClick={() => setShowCustomMode((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              {showCustomMode ? 'Back to Catalog Log' : 'Add Custom Meal'}
            </button>
          </div>

          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Idli, Dosa, Pongal, Sambar, Chapati, Fruits..."
                className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter food category"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <label className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-slate-600">
            <input
              type="checkbox"
              checked={respectConstraints}
              onChange={(e) => setRespectConstraints(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            Filter by my saved dietary preference & allergies
          </label>

          <div className="mt-4 max-h-96 space-y-2 overflow-y-auto pr-1">
            {foods.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
                No matching foods found. Try clearing filters or add a custom meal.
              </p>
            ) : (
              foods.map((item) => {
                const isSelected = selectedFood?.id === item.id && !showCustomMode
                return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between rounded-xl border p-3 transition-colors ${
                      isSelected
                        ? 'border-emerald-500 bg-emerald-50/50'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 pr-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900">
                          {item.name}
                        </p>
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                            item.source_type === 'reference'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {item.source_type}
                        </span>
                        {item.allergen_flags.map((flag) => (
                          <span
                            key={flag}
                            className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-700"
                          >
                            {flag}
                          </span>
                        ))}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {item.serving_unit} · <strong>{item.calories_per_serving} kcal</strong> ·
                        P {item.protein_g}g · C {item.carbs_g}g · F {item.fat_g}g
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-400">
                        {item.source_note}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setShowCustomMode(false)
                        setSelectedFood(item)
                        setServingQuantity('1')
                      }}
                      className="shrink-0 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      Select
                    </button>
                  </div>
                )
              })
            )}
          </div>
        </section>

        {/* Log Form Panel */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          {showCustomMode ? (
            <form onSubmit={(e) => void handleLogCustomFood(e)} className="space-y-3.5">
              <h2 className="text-base font-semibold text-slate-900">
                Add Custom Food / Meal
              </h2>
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Food Name *
                </label>
                <input
                  type="text"
                  required
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="e.g. Ragi Dosa"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600">
                    Meal Category
                  </label>
                  <select
                    value={mealCategory}
                    onChange={(e) => setMealCategory(e.target.value as MealCategory)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  >
                    {Object.entries(MEAL_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">
                    Serving Label
                  </label>
                  <input
                    type="text"
                    required
                    value={customUnit}
                    onChange={(e) => setCustomUnit(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600">
                    Calories (kcal) *
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    required
                    value={customCalories}
                    onChange={(e) => setCustomCalories(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">
                    Weight (grams)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={customGrams}
                    onChange={(e) => setCustomGrams(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600">
                    Protein (g)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    value={customProtein}
                    onChange={(e) => setCustomProtein(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">
                    Carbs (g)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    value={customCarbs}
                    onChange={(e) => setCustomCarbs(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">
                    Fat (g)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    value={customFat}
                    onChange={(e) => setCustomFat(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={saveToCatalog}
                  onChange={(e) => setSaveToCatalog(e.target.checked)}
                />
                Save to my searchable food catalog for future reuse
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Add to Diary'}
              </button>
            </form>
          ) : !selectedFood ? (
            <div className="flex h-full min-h-[16rem] flex-col items-center justify-center text-center">
              <UtensilsCrossed className="h-8 w-8 text-slate-400" />
              <p className="mt-3 text-sm font-semibold text-slate-800">
                Select a food item from the catalog
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Click &ldquo;Select&rdquo; next to any Indian/South Indian or general
                food item to choose serving quantity and meal slot.
              </p>
            </div>
          ) : (
            <form onSubmit={(e) => void handleLogSelectedFood(e)} className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Log: {selectedFood.name}
                </h2>
                <p className="text-xs text-slate-500">
                  Base serving: {selectedFood.serving_unit} ({selectedFood.source_type})
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Meal Category
                </label>
                <select
                  value={mealCategory}
                  onChange={(e) => setMealCategory(e.target.value as MealCategory)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                >
                  {Object.entries(MEAL_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Serving Quantity (× {selectedFood.serving_unit})
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    type="number"
                    step="0.25"
                    min={0.25}
                    max={50}
                    required
                    value={servingQuantity}
                    onChange={(e) => setServingQuantity(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                  {['0.5', '1', '2', '3'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setServingQuantity(preset)}
                      className="rounded-xl border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      {preset}×
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 p-3.5 text-xs">
                <p className="font-semibold text-slate-800">
                  Calculated Total ({selectedFood.source_type === 'reference' ? 'Reference' : 'Estimate'})
                </p>
                <p className="mt-1 text-slate-600">
                  <strong>
                    {(selectedFood.calories_per_serving * previewMultiplier).toFixed(1)}{' '}
                    kcal
                  </strong>{' '}
                  · P {(selectedFood.protein_g * previewMultiplier).toFixed(1)}g · C{' '}
                  {(selectedFood.carbs_g * previewMultiplier).toFixed(1)}g · F{' '}
                  {(selectedFood.fat_g * previewMultiplier).toFixed(1)}g
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={logNotes}
                  onChange={(e) => setLogNotes(e.target.value)}
                  placeholder="e.g. Homemade with light oil"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {submitting ? 'Logging...' : `Log to ${MEAL_LABELS[mealCategory]}`}
              </button>
            </form>
          )}
        </section>
      </div>

      {/* Meal Sections */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">
          Logged Meals for {diary?.summary_date ?? selectedDate}
        </h2>

        {loading ? (
          <p className="mt-4 text-sm text-slate-500">Loading diary entries...</p>
        ) : !diary || diary.entries.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
            <p className="text-sm font-medium text-slate-700">
              No food entries recorded for {selectedDate}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Select a food above or add a custom meal to begin tracking your nutrition.
            </p>
          </div>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {(Object.keys(MEAL_LABELS) as MealCategory[]).map((cat) => {
              const catEntries = diary.entries.filter((e) => e.meal_category === cat)
              return (
                <div
                  key={cat}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                >
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {MEAL_LABELS[cat]}
                    </h3>
                    <span className="text-xs font-semibold text-emerald-700">
                      {diary.meal_calories[cat]} kcal
                    </span>
                  </div>

                  {catEntries.length === 0 ? (
                    <p className="mt-3 text-xs text-slate-400">
                      No items logged in {MEAL_LABELS[cat]}.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2.5">
                      {catEntries.map((entry) => (
                        <li
                          key={entry.id}
                          className="rounded-xl border border-slate-200 bg-white p-3 text-xs"
                        >
                          {editingId === entry.id ? (
                            <div className="space-y-2">
                              <p className="font-semibold text-slate-900">
                                {entry.food_name}
                              </p>
                              <div className="flex flex-wrap gap-2">
                                <input
                                  type="number"
                                  step="0.25"
                                  min={0.25}
                                  value={editQuantity}
                                  onChange={(e) => setEditQuantity(e.target.value)}
                                  className="w-20 rounded-lg border border-slate-300 px-2 py-1"
                                />
                                <select
                                  value={editMealCategory}
                                  onChange={(e) =>
                                    setEditMealCategory(e.target.value as MealCategory)
                                  }
                                  className="rounded-lg border border-slate-300 bg-white px-2 py-1"
                                >
                                  {Object.entries(MEAL_LABELS).map(([k, label]) => (
                                    <option key={k} value={k}>
                                      {label}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => void handleSaveEdit(entry.id)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white"
                                >
                                  <Check className="h-3 w-3" />
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-slate-600"
                                >
                                  <X className="h-3 w-3" />
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span className="font-semibold text-slate-900">
                                    {entry.food_name}
                                  </span>
                                  {entry.is_estimate && (
                                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                                      Estimate
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 text-slate-500">
                                  {entry.serving_quantity} × {entry.serving_unit} ·{' '}
                                  <strong className="text-slate-700">
                                    {entry.calories} kcal
                                  </strong>{' '}
                                  (P {entry.protein_g}g · C {entry.carbs_g}g · F{' '}
                                  {entry.fat_g}g)
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => startEditing(entry)}
                                  aria-label={`Edit ${entry.food_name}`}
                                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteEntry(entry.id)}
                                  aria-label={`Delete ${entry.food_name}`}
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>

      <p className="text-xs text-slate-500">
        Nutritional values labeled &ldquo;Estimate&rdquo; reflect standard recipe portions
        and vary with oil, ghee, and cooking style. Values labeled &ldquo;Reference&rdquo;
        derive from standard food composition tables.
      </p>
    </div>
  )
}
