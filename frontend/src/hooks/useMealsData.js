import { useCallback, useEffect, useState } from 'react'
import { apiJson, apiJsonRequest, apiRequest } from '@/lib/api'

function normalizePlanPayload(form) {
  return {
    date: form.date,
    type: form.type,
    recipe_id: form.recipe_id ? Number(form.recipe_id) : null,
    note: form.note || '',
  }
}

export function useMealsData(toast) {
  const [recipes, setRecipes] = useState([])
  const [mealPlans, setMealPlans] = useState([])
  const [isLoading, setIsLoading] = useState(true)

  const fetchData = useCallback(async (signal) => {
    try {
      setIsLoading(true)
      const [recipesData, plansData] = await Promise.all([
        apiJson('/api/meal/recipes', { signal }, 'Failed to load recipes'),
        apiJson('/api/meal/plans', { signal }, 'Failed to load meal plans'),
      ])

      setRecipes(recipesData)
      setMealPlans(plansData)
    } catch (error) {
      if (error.name !== 'AbortError') toast.error('Failed to load meals', error.message)
    } finally {
      setIsLoading(false)
    }
  }, [toast])

  useEffect(() => {
    const abortController = new AbortController()
    fetchData(abortController.signal)
    return () => abortController.abort()
  }, [fetchData])

  const saveRecipe = async (form, currentRecipe) => {
    const saved = currentRecipe
      ? await apiJsonRequest(
          `/api/meal/recipes/${currentRecipe.id}`,
          { method: 'PATCH', body: form },
          'Failed to update recipe',
        )
      : await apiJsonRequest(
          '/api/meal/recipes',
          { method: 'POST', body: form },
          'Failed to create recipe',
        )

    await fetchData()
    return saved
  }

  const savePlan = async (form, currentPlan) => {
    const payload = normalizePlanPayload(form)
    const saved = currentPlan
      ? await apiJsonRequest(
          `/api/meal/plans/${currentPlan.id}`,
          { method: 'PATCH', body: payload },
          'Failed to update meal plan',
        )
      : await apiJsonRequest(
          '/api/meal/plans',
          { method: 'POST', body: payload },
          'Failed to create meal plan',
        )

    await fetchData()
    return saved
  }

  const deleteRecipe = async (item) => {
    await apiRequest(`/api/meal/recipes/${item.id}`, { method: 'DELETE' }, 'Failed to delete recipe')
    await fetchData()
  }

  const deletePlan = async (item) => {
    await apiRequest(`/api/meal/plans/${item.id}`, { method: 'DELETE' }, 'Failed to delete meal plan')
    await fetchData()
  }

  return { recipes, mealPlans, isLoading, saveRecipe, savePlan, deleteRecipe, deletePlan }
}
