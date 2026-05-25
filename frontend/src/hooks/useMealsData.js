import { useCallback } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiJson, apiJsonRequest, apiRequest } from '@/lib/api'
import { queryKeys } from '@/lib/query'

function normalizePlanPayload(form) {
  return {
    date: form.date,
    type: form.type,
    recipe_id: form.recipe_id ? Number(form.recipe_id) : null,
    note: form.note || '',
  }
}

export function useMealsData() {
  const queryClient = useQueryClient()

  const recipesQuery = useQuery({
    queryKey: queryKeys.mealRecipes,
    queryFn: ({ signal }) => apiJson('/api/meal/recipes', { signal }, 'Failed to load recipes'),
  })

  const plansQuery = useQuery({
    queryKey: queryKeys.mealPlans,
    queryFn: ({ signal }) => apiJson('/api/meal/plans', { signal }, 'Failed to load meal plans'),
  })

  const invalidateMeals = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.mealRecipes }),
      queryClient.invalidateQueries({ queryKey: queryKeys.mealPlans }),
    ])
  }, [queryClient])

  const saveRecipeMutation = useMutation({
    mutationFn: ({ form, currentRecipe }) => {
      const url = currentRecipe ? `/api/meal/recipes/${currentRecipe.id}` : '/api/meal/recipes'
      const method = currentRecipe ? 'PATCH' : 'POST'

      return apiJsonRequest(url, { method, body: form }, currentRecipe ? 'Failed to update recipe' : 'Failed to create recipe')
    },
    onSuccess: invalidateMeals,
  })

  const savePlanMutation = useMutation({
    mutationFn: ({ form, currentPlan }) => {
      const url = currentPlan ? `/api/meal/plans/${currentPlan.id}` : '/api/meal/plans'
      const method = currentPlan ? 'PATCH' : 'POST'

      return apiJsonRequest(
        url,
        { method, body: normalizePlanPayload(form) },
        currentPlan ? 'Failed to update meal plan' : 'Failed to create meal plan',
      )
    },
    onSuccess: invalidateMeals,
  })

  const deleteRecipeMutation = useMutation({
    mutationFn: (item) => apiRequest(`/api/meal/recipes/${item.id}`, { method: 'DELETE' }, 'Failed to delete recipe'),
    onSuccess: invalidateMeals,
  })

  const deletePlanMutation = useMutation({
    mutationFn: (item) => apiRequest(`/api/meal/plans/${item.id}`, { method: 'DELETE' }, 'Failed to delete meal plan'),
    onSuccess: invalidateMeals,
  })

  const saveRecipe = useCallback(
    (form, currentRecipe) => saveRecipeMutation.mutateAsync({ form, currentRecipe }),
    [saveRecipeMutation],
  )

  const savePlan = useCallback(
    (form, currentPlan) => savePlanMutation.mutateAsync({ form, currentPlan }),
    [savePlanMutation],
  )

  const deleteRecipe = useCallback(
    (item) => deleteRecipeMutation.mutateAsync(item),
    [deleteRecipeMutation],
  )

  const deletePlan = useCallback(
    (item) => deletePlanMutation.mutateAsync(item),
    [deletePlanMutation],
  )

  return {
    recipes: recipesQuery.data || [],
    mealPlans: plansQuery.data || [],
    isLoading: recipesQuery.isLoading || plansQuery.isLoading,
    isError: recipesQuery.isError || plansQuery.isError,
    error: recipesQuery.error || plansQuery.error || null,
    saveRecipe,
    savePlan,
    deleteRecipe,
    deletePlan,
  }
}
