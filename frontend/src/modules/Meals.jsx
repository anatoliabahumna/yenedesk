import { useState } from 'react'
import { BookOpen, Calendar } from 'lucide-react'
import { useToast } from '@/components/ui/use-toast'
import { PageHeader } from '@/components/app/PageHeader'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { DeleteConfirmDialog } from '@/components/app/DeleteConfirmDialog'
import { DiscardChangesDialog } from '@/components/app/DiscardChangesDialog'
import { RecipeDialog } from './components/RecipeDialog'
import { PlanDialog } from './components/PlanDialog'
import { RecipeList } from './components/RecipeList'
import { MealPlanList } from './components/MealPlanList'
import { useMealsData } from '@/hooks/useMealsData'
import { useFormDialogState } from '@/hooks/useFormDialogState'
import { getLocalDateString } from '@/lib/dates'

const VIEWS = [
  { id: 'plans', label: 'Meal Plans', icon: Calendar },
  { id: 'recipes', label: 'Recipes', icon: BookOpen },
]

function createRecipeForm() {
  return { title: '', ingredients: '', steps: '' }
}

function createPlanForm() {
  return { date: getLocalDateString(), type: 'dinner', recipe_id: '', note: '' }
}

export default function Meals() {
  const { toast } = useToast()
  const { recipes, mealPlans, isLoading, saveRecipe, savePlan, deleteRecipe, deletePlan } = useMealsData(toast)

  const [view, setView] = useState('plans')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [highlightedId, setHighlightedId] = useState(null)
  const [currentRecipe, setCurrentRecipe] = useState(null)
  const [currentPlan, setCurrentPlan] = useState(null)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [itemToDelete, setItemToDelete] = useState(null)
  const [deleteType, setDeleteType] = useState(null)
  const [recipeErrors, setRecipeErrors] = useState({})
  const [planErrors, setPlanErrors] = useState({})

  const recipeDialog = useFormDialogState(createRecipeForm, {
    onReset: () => {
      setCurrentRecipe(null)
      setRecipeErrors({})
    },
  })

  const planDialog = useFormDialogState(createPlanForm, {
    onReset: () => {
      setCurrentPlan(null)
      setPlanErrors({})
    },
  })

  const validateRecipeForm = () => {
    const errors = {}
    if (!recipeDialog.form.title.trim()) errors.title = 'Recipe title is required'
    if (recipeDialog.form.title.length > 100) errors.title = 'Title must be under 100 characters'
    setRecipeErrors(errors)
    return Object.keys(errors).length === 0
  }

  const validatePlanForm = () => {
    const errors = {}
    if (!planDialog.form.date) errors.date = 'Date is required'
    setPlanErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleRecipeSubmit = async (event) => {
    event.preventDefault()
    if (!validateRecipeForm()) return

    setIsSubmitting(true)
    try {
      const saved = await saveRecipe(recipeDialog.form, currentRecipe)
      recipeDialog.closeImmediately()
      toast.success(currentRecipe ? 'Recipe updated' : 'Recipe created')

      if (!currentRecipe && saved.id) {
        setHighlightedId(saved.id)
        window.setTimeout(() => setHighlightedId(null), 3000)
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
      const saved = await savePlan(planDialog.form, currentPlan)
      planDialog.closeImmediately()
      toast.success(currentPlan ? 'Meal plan updated' : 'Meal plan created')

      if (!currentPlan && saved.id) {
        setHighlightedId(saved.id)
        window.setTimeout(() => setHighlightedId(null), 3000)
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
    recipeDialog.openNew()
  }

  const openEditRecipe = (recipe) => {
    setCurrentRecipe(recipe)
    recipeDialog.openWithForm({ title: recipe.title, ingredients: recipe.ingredients || '', steps: recipe.steps || '' })
  }

  const openNewPlan = () => {
    setCurrentPlan(null)
    planDialog.openNew()
  }

  const openEditPlan = (plan) => {
    setCurrentPlan(plan)
    planDialog.openWithForm({ date: plan.date, type: plan.type || 'dinner', recipe_id: plan.recipe_id || '', note: plan.note || '' })
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-24 w-full animate-pulse rounded-xl bg-muted/50" />
        <div className="h-10 w-64 animate-pulse rounded-md bg-muted/50" />
        <div className="surface-panel overflow-hidden">
          <div className="h-12 w-full border-b border-border/50 bg-muted/20" />
          {[...Array(4)].map((_, i) => (
            <div key={i} className="flex h-14 items-center gap-4 border-b border-border/50 px-4 last:border-0">
              <div className="h-4 w-24 animate-pulse rounded bg-muted/60" />
              <div className="h-4 w-16 animate-pulse rounded bg-muted/60" />
              <div className="h-4 w-32 animate-pulse rounded bg-muted/60" />
              <div className="h-4 w-full max-w-[180px] animate-pulse rounded bg-muted/40" />
            </div>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Meals"
        description="Plan upcoming meals and keep a concise cookbook of recipes you actually reuse."
        actions={<SegmentedControl items={VIEWS} value={view} onChange={setView} />}
      />

      {view === 'plans' ? (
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
      ) : (
        <RecipeList
          recipes={recipes}
          highlightedId={highlightedId}
          onNew={openNewRecipe}
          onEdit={openEditRecipe}
          onDelete={(recipe) => {
            setItemToDelete(recipe)
            setDeleteType('recipe')
            setIsDeleteDialogOpen(true)
          }}
        />
      )}

      <RecipeDialog
        isOpen={recipeDialog.isOpen}
        onOpenChange={recipeDialog.handleOpenChange}
        currentRecipe={currentRecipe}
        form={recipeDialog.form}
        setForm={recipeDialog.setForm}
        formErrors={recipeErrors}
        isSubmitting={isSubmitting}
        onSubmit={handleRecipeSubmit}
      />

      <PlanDialog
        isOpen={planDialog.isOpen}
        onOpenChange={planDialog.handleOpenChange}
        currentPlan={currentPlan}
        form={planDialog.form}
        setForm={planDialog.setForm}
        formErrors={planErrors}
        isSubmitting={isSubmitting}
        onSubmit={handlePlanSubmit}
        recipes={recipes}
      />

      <DiscardChangesDialog
        isOpen={recipeDialog.showDiscardDialog}
        onOpenChange={recipeDialog.setShowDiscardDialog}
        onDiscard={recipeDialog.closeImmediately}
        description="You have unsaved edits in the current recipe form."
      />

      <DiscardChangesDialog
        isOpen={planDialog.showDiscardDialog}
        onOpenChange={planDialog.setShowDiscardDialog}
        onDiscard={planDialog.closeImmediately}
        description="You have unsaved edits in the current meal form."
      />

      <DeleteConfirmDialog
        isOpen={isDeleteDialogOpen}
        onClose={setIsDeleteDialogOpen}
        onConfirm={handleDelete}
        isDeleting={isDeleting}
      />
    </div>
  )
}
