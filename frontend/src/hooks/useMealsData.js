import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '@/lib/api'

export function useMealsData(toast) {
  const [recipes, setRecipes] = useState([])
  const [mealPlans, setMealPlans] = useState([])
  const [isLoading, setIsLoading] = useState(true)

  const fetchData = useCallback(async (signal) => {
    try {
      setIsLoading(true)
      const [recipesResponse, plansResponse] = await Promise.all([
        apiFetch('/api/meal/recipes', { signal }),
        apiFetch('/api/meal/plans', { signal }),
      ])

      if (!recipesResponse.ok || !plansResponse.ok) {
        throw new Error('Failed to fetch meal data')
      }

      const [recipesData, plansData] = await Promise.all([recipesResponse.json(), plansResponse.json()])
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
    const response = currentRecipe
      ? await apiFetch(`/api/meal/recipes/${currentRecipe.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(form),
        })
      : await apiFetch('/api/meal/recipes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(form),
        })

    if (!response.ok) throw new Error(currentRecipe ? 'Failed to update recipe' : 'Failed to create recipe')
    const saved = await response.json()
    await fetchData()
    return saved
  }

  const savePlan = async (form, currentPlan) => {
    const response = currentPlan
      ? await apiFetch(`/api/meal/plans/${currentPlan.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(form),
        })
      : await apiFetch('/api/meal/plans', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(form),
        })

    if (!response.ok) throw new Error(currentPlan ? 'Failed to update meal plan' : 'Failed to create meal plan')
    const saved = await response.json()
    await fetchData()
    return saved
  }

  const deleteRecipe = async (item) => {
    const response = await apiFetch(`/api/meal/recipes/${item.id}`, { method: 'DELETE' })
    if (!response.ok) throw new Error('Failed to delete recipe')
    await fetchData()
  }

  const deletePlan = async (item) => {
    const response = await apiFetch(`/api/meal/plans/${item.id}`, { method: 'DELETE' })
    if (!response.ok) throw new Error('Failed to delete meal plan')
    await fetchData()
  }

  return { recipes, mealPlans, isLoading, saveRecipe, savePlan, deleteRecipe, deletePlan }
}
