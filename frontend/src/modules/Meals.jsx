import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, Calendar } from 'lucide-react'
import { Masthead } from '@/components/app/Masthead'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { Surface } from '@/components/ui/surface'
import { useToast } from '@/components/ui/use-toast'
import { SegmentedControl, SegmentedPanel } from '@/components/app/SegmentedControl'
import { DeleteConfirmDialog } from '@/components/app/DeleteConfirmDialog'
import { RecipeDialog } from './components/RecipeDialog'
import { PlanDialog } from './components/PlanDialog'
import { RecipeList } from './components/RecipeList'
import { MealPlanList } from './components/MealPlanList'
import { useMealsData } from '@/hooks/useMealsData'
import { getLocalDateString } from '@/lib/dates'
import { formatShortDate } from '@/lib/formatters'

const VIEWS = [
  { id: 'plans', label: 'Meal plans', icon: Calendar },
  { id: 'recipes', label: 'Recipes', icon: BookOpen },
]

const WEEK_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function planCountLabel(count) {
  if (!count) return 'empty'
  return `${count} ${count === 1 ? 'plan' : 'plans'}`
}

function buildMealWeek(mealPlans) {
  const today = new Date()
  const monday = new Date(today)
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7))

  return Array.from({ length: 7 }).map((_, index) => {
    const date = new Date(monday)
    date.setDate(monday.getDate() + index)
    const key = date.toISOString().slice(0, 10)
    const plans = mealPlans.filter((plan) => plan.date === key)
    return { key, label: WEEK_LABELS[index], plans }
  })
}

function MealWeekStrip({ days, onSelectDate }) {
  return (
    <div className="grid grid-cols-7 gap-1.5" aria-label="Meal week strip">
      {days.map((day) => (
        <button
          key={day.key}
          type="button"
          className="flex min-h-14 flex-col items-center justify-center rounded-md border border-border bg-surface px-1 text-center transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => onSelectDate(day.key)}
          aria-label={`${day.label} ${formatShortDate(day.key)} meal slot`}
        >
          <span className="text-xs font-medium text-foreground">{day.label}</span>
          <span className="mt-0.5 yd-eyebrow">{planCountLabel(day.plans.length)}</span>
        </button>
      ))}
    </div>
  )
}

export default function Meals({ embedded = false } = {}) {
  const { toast } = useToast()
  const { recipes, mealPlans, isLoading, isError, error, saveRecipe, savePlan, deleteRecipe, deletePlan } = useMealsData(toast)

  const [view, setView] = useState('plans')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [showUnsavedWarning, setShowUnsavedWarning] = useState(false)
  const [highlightedId, setHighlightedId] = useState(null)
  const highlightTimerRef = useRef(null)

  const [isRecipeDialogOpen, setIsRecipeDialogOpen] = useState(false)
  const [currentRecipe, setCurrentRecipe] = useState(null)
  const initialRecipeForm = { title: '', ingredients: '', steps: '' }
  const [recipeForm, setRecipeForm] = useState(initialRecipeForm)
  const originalRecipeForm = useRef(initialRecipeForm)

  const [isPlanDialogOpen, setIsPlanDialogOpen] = useState(false)
  const [currentPlan, setCurrentPlan] = useState(null)
  const initialPlanForm = { date: getLocalDateString(), type: 'dinner', recipe_id: '', note: '' }
  const [planForm, setPlanForm] = useState(initialPlanForm)
  const originalPlanForm = useRef(initialPlanForm)

  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [itemToDelete, setItemToDelete] = useState(null)
  const [deleteType, setDeleteType] = useState(null)
  const [formErrors, setFormErrors] = useState({})
  const weekDays = useMemo(() => buildMealWeek(mealPlans), [mealPlans])
  const plannedThisWeek = weekDays.filter((day) => day.plans.length > 0).length

  useEffect(() => () => window.clearTimeout(highlightTimerRef.current), [])

  const flashHighlight = (id) => {
    window.clearTimeout(highlightTimerRef.current)
    setHighlightedId(id)
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedId(null)
      highlightTimerRef.current = null
    }, 3000)
  }

  useEffect(() => {
    const recipeChanges =
      recipeForm.title !== originalRecipeForm.current.title ||
      recipeForm.ingredients !== originalRecipeForm.current.ingredients ||
      recipeForm.steps !== originalRecipeForm.current.steps

    const planChanges =
      planForm.date !== originalPlanForm.current.date ||
      planForm.type !== originalPlanForm.current.type ||
      planForm.recipe_id !== originalPlanForm.current.recipe_id ||
      planForm.note !== originalPlanForm.current.note

    setHasUnsavedChanges(recipeChanges || planChanges)
  }, [recipeForm, planForm])

  const validateRecipeForm = () => {
    const errors = {}
    if (!recipeForm.title.trim()) errors.title = 'Recipe title is required'
    if (recipeForm.title.length > 100) errors.title = 'Title must be under 100 characters'
    setFormErrors(errors)
    return Object.keys(errors).length === 0
  }

  const validatePlanForm = () => {
    const errors = {}
    if (!planForm.date) errors.date = 'Date is required'
    setFormErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleRecipeSubmit = async (event) => {
    event.preventDefault()
    if (!validateRecipeForm()) return

    setIsSubmitting(true)
    try {
      const saved = await saveRecipe(recipeForm, currentRecipe)
      setIsRecipeDialogOpen(false)
      setRecipeForm(initialRecipeForm)
      setCurrentRecipe(null)
      setHasUnsavedChanges(false)
      setFormErrors({})
      toast.success(currentRecipe ? 'Recipe updated' : 'Recipe created')

      if (!currentRecipe && saved.id) {
        flashHighlight(saved.id)
      }
    } catch (error) {
      toast.error('Failed to save recipe', error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handlePlanSubmit = async (event) => {
    event.preventDefault()
    if (!validatePlanForm()) return

    setIsSubmitting(true)
    try {
      const saved = await savePlan(planForm, currentPlan)
      setIsPlanDialogOpen(false)
      setPlanForm(initialPlanForm)
      setCurrentPlan(null)
      setHasUnsavedChanges(false)
      setFormErrors({})
      toast.success(currentPlan ? 'Meal plan updated' : 'Meal plan created')

      if (!currentPlan && saved.id) {
        flashHighlight(saved.id)
      }
    } catch (error) {
      toast.error('Failed to save meal plan', error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDelete = async () => {
    setIsDeleting(true)
    try {
      if (deleteType === 'recipe') {
        await deleteRecipe(itemToDelete)
        toast.success('Recipe deleted')
      } else {
        await deletePlan(itemToDelete)
        toast.success('Meal plan deleted')
      }
      setIsDeleteDialogOpen(false)
      setItemToDelete(null)
    } catch (error) {
      toast.error(`Failed to delete ${deleteType}`, error.message)
    } finally {
      setIsDeleting(false)
    }
  }

  const openNewRecipe = () => {
    setCurrentRecipe(null)
    setRecipeForm(initialRecipeForm)
    originalRecipeForm.current = initialRecipeForm
    setFormErrors({})
    setHasUnsavedChanges(false)
    setIsRecipeDialogOpen(true)
  }

  const openEditRecipe = (recipe) => {
    const nextForm = { title: recipe.title, ingredients: recipe.ingredients || '', steps: recipe.steps || '' }
    setCurrentRecipe(recipe)
    setRecipeForm(nextForm)
    originalRecipeForm.current = nextForm
    setFormErrors({})
    setHasUnsavedChanges(false)
    setIsRecipeDialogOpen(true)
  }

  const openNewPlan = () => {
    setCurrentPlan(null)
    setPlanForm(initialPlanForm)
    originalPlanForm.current = initialPlanForm
    setFormErrors({})
    setHasUnsavedChanges(false)
    setIsPlanDialogOpen(true)
  }

  const openNewPlanForDate = (date) => {
    setCurrentPlan(null)
    const nextForm = { ...initialPlanForm, date }
    setPlanForm(nextForm)
    originalPlanForm.current = nextForm
    setFormErrors({})
    setHasUnsavedChanges(false)
    setIsPlanDialogOpen(true)
  }

  const openEditPlan = (plan) => {
    const nextForm = { date: plan.date, type: plan.type || 'dinner', recipe_id: plan.recipe_id || '', note: plan.note || '' }
    setCurrentPlan(plan)
    setPlanForm(nextForm)
    originalPlanForm.current = nextForm
    setFormErrors({})
    setHasUnsavedChanges(false)
    setIsPlanDialogOpen(true)
  }

  const confirmCloseDialog = () => {
    setShowUnsavedWarning(false)
    setIsRecipeDialogOpen(false)
    setIsPlanDialogOpen(false)
    setRecipeForm(initialRecipeForm)
    setPlanForm(initialPlanForm)
    setCurrentRecipe(null)
    setCurrentPlan(null)
    setFormErrors({})
    setHasUnsavedChanges(false)
  }

  const handleRecipeDialogClose = (open) => {
    if (!open && hasUnsavedChanges) {
      setShowUnsavedWarning(true)
      return
    }
    setIsRecipeDialogOpen(open)
    if (!open) {
      setRecipeForm(initialRecipeForm)
      setCurrentRecipe(null)
      setFormErrors({})
      setHasUnsavedChanges(false)
    }
  }

  const handlePlanDialogClose = (open) => {
    if (!open && hasUnsavedChanges) {
      setShowUnsavedWarning(true)
      return
    }
    setIsPlanDialogOpen(open)
    if (!open) {
      setPlanForm(initialPlanForm)
      setCurrentPlan(null)
      setFormErrors({})
      setHasUnsavedChanges(false)
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-6" role="status" aria-live="polite">
        <span className="sr-only">Loading meals…</span>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-10 w-64" />
        <Surface className="overflow-hidden">
          <div className="h-12 w-full border-b border-border/50 bg-muted/20" />
          {[...Array(4)].map((_, i) => (
            <div key={i} className="flex h-14 items-center gap-4 border-b border-border/50 px-4 last:border-0">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-4 w-full max-w-[180px]" />
            </div>
          ))}
        </Surface>
      </div>
    )
  }

  if (isError) {
    return (
      <Surface role="alert" className="space-y-2 p-5">
        <h2 className="text-sm font-semibold text-foreground">Meal data failed to load</h2>
        <p className="text-sm text-muted-foreground">{error?.message || 'Check the backend and try again.'}</p>
      </Surface>
    )
  }

  return (
    <div className="space-y-6">
      {embedded ? null : (
        <Masthead
          module="meals"
          kicker="Kitchen"
          title="Meals"
          artifact={(
            <div className="w-full min-w-64 space-y-3 rounded-md border border-border bg-surface-muted/70 p-3 md:w-80">
              <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <span className="font-data uppercase">{plannedThisWeek} / 7 planned</span>
                <span>{recipes.length} recipe{recipes.length === 1 ? '' : 's'}</span>
              </div>
              <MealWeekStrip days={weekDays} onSelectDate={openNewPlanForDate} />
            </div>
          )}
        >
          Plan the week and keep repeatable recipes close to the daily schedule.
        </Masthead>
      )}

      <Surface className="p-3">
        <SegmentedControl
          items={VIEWS}
          value={view}
          onChange={setView}
          label="Meal views"
          semantic="tabs"
          idPrefix="meal-view"
        />
      </Surface>

      {view === 'plans' ? (
        <SegmentedPanel idPrefix="meal-view" value="plans">
          <MealPlanList
            mealPlans={mealPlans}
            recipes={recipes}
            highlightedId={highlightedId}
            onNew={openNewPlan}
            onEdit={openEditPlan}
            onDelete={(plan) => {
              setItemToDelete(plan)
              setDeleteType('plan')
              setIsDeleteDialogOpen(true)
            }}
          />
        </SegmentedPanel>
      ) : (
        <SegmentedPanel idPrefix="meal-view" value="recipes">
          <RecipeList
            recipes={recipes}
            mealPlans={mealPlans}
            highlightedId={highlightedId}
            onNew={openNewRecipe}
            onEdit={openEditRecipe}
            onDelete={(recipe) => {
              setItemToDelete(recipe)
              setDeleteType('recipe')
              setIsDeleteDialogOpen(true)
            }}
          />
        </SegmentedPanel>
      )}

      <RecipeDialog
        isOpen={isRecipeDialogOpen}
        onOpenChange={handleRecipeDialogClose}
        currentRecipe={currentRecipe}
        form={recipeForm}
        setForm={setRecipeForm}
        formErrors={formErrors}
        isSubmitting={isSubmitting}
        onSubmit={handleRecipeSubmit}
      />

      <PlanDialog
        isOpen={isPlanDialogOpen}
        onOpenChange={handlePlanDialogClose}
        currentPlan={currentPlan}
        form={planForm}
        setForm={setPlanForm}
        formErrors={formErrors}
        isSubmitting={isSubmitting}
        onSubmit={handlePlanSubmit}
        recipes={recipes}
      />

      <Dialog open={showUnsavedWarning} onOpenChange={setShowUnsavedWarning}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Discard changes</DialogTitle>
            <DialogDescription>You have unsaved edits in the current meal form.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowUnsavedWarning(false)}>
              Keep editing
            </Button>
            <Button variant="destructive" onClick={confirmCloseDialog}>
              Discard changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        isOpen={isDeleteDialogOpen}
        onClose={setIsDeleteDialogOpen}
        onConfirm={handleDelete}
        isDeleting={isDeleting}
        title={deleteType === 'recipe' ? 'Delete recipe' : 'Delete meal plan'}
        description="This item will be removed permanently."
      />
    </div>
  )
}
