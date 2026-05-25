import { useCallback } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiJsonRequest, apiRequest } from '@/lib/api'
import { queryKeys } from '@/lib/query'

function normalizeWorkoutPayload(form) {
  return {
    ...form,
    duration_minutes: form.duration_minutes === '' ? 0 : Number(form.duration_minutes),
    calories_burned: form.calories_burned === '' ? 0 : Number(form.calories_burned),
    steps: form.steps === '' ? 0 : Number(form.steps),
  }
}

function sameId(left, right) {
  return String(left) === String(right)
}

export function useFitnessData(toast) {
  const queryClient = useQueryClient()
  const workoutsQuery = useQuery({
    queryKey: queryKeys.fitnessWorkouts,
    queryFn: ({ signal }) => apiJsonRequest('/api/fitness/workouts', { signal }, 'Failed to fetch workouts'),
  })

  const saveWorkoutMutation = useMutation({
    mutationFn: ({ form, currentWorkout }) => {
      const url = currentWorkout ? `/api/fitness/workouts/${currentWorkout.id}` : '/api/fitness/workouts'
      const method = currentWorkout ? 'PATCH' : 'POST'
      return apiJsonRequest(url, { method, body: normalizeWorkoutPayload(form) }, currentWorkout ? 'Failed to update workout' : 'Failed to create workout')
    },
    onMutate: async ({ form, currentWorkout }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.fitnessWorkouts })
      const snapshot = queryClient.getQueryData(queryKeys.fitnessWorkouts)
      const optimisticId = currentWorkout?.id || `pending-${Date.now()}`
      const optimisticWorkout = {
        ...(currentWorkout || {}),
        ...normalizeWorkoutPayload(form),
        id: optimisticId,
      }

      queryClient.setQueryData(queryKeys.fitnessWorkouts, (current = []) => {
        if (!Array.isArray(current)) return current
        if (currentWorkout) {
          return current.map((workout) => (sameId(workout.id, currentWorkout.id) ? optimisticWorkout : workout))
        }
        return [optimisticWorkout, ...current]
      })

      return { snapshot, optimisticId }
    },
    onSuccess: (savedWorkout, _variables, context) => {
      if (!savedWorkout || !context?.optimisticId) return
      queryClient.setQueryData(queryKeys.fitnessWorkouts, (current = []) => (
        Array.isArray(current)
          ? current.map((workout) => (sameId(workout.id, context.optimisticId) ? savedWorkout : workout))
          : current
      ))
    },
    onError: (error, _variables, context) => {
      queryClient.setQueryData(queryKeys.fitnessWorkouts, context?.snapshot)
      toast.error('Failed to save workout', error.message)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.fitnessWorkouts })
    },
  })

  const deleteWorkoutMutation = useMutation({
    mutationFn: (workout) => apiRequest(`/api/fitness/workouts/${workout.id}`, { method: 'DELETE' }, 'Failed to delete workout'),
    onMutate: async (workout) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.fitnessWorkouts })
      const snapshot = queryClient.getQueryData(queryKeys.fitnessWorkouts)
      queryClient.setQueryData(queryKeys.fitnessWorkouts, (current = []) => (
        Array.isArray(current) ? current.filter((item) => !sameId(item.id, workout.id)) : current
      ))
      return { snapshot }
    },
    onSuccess: () => {
      toast.success('Workout deleted')
    },
    onError: (error, _workout, context) => {
      queryClient.setQueryData(queryKeys.fitnessWorkouts, context?.snapshot)
      toast.error('Failed to delete workout', error.message)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.fitnessWorkouts })
    },
  })

  const saveWorkout = useCallback(
    (form, currentWorkout) => saveWorkoutMutation.mutateAsync({ form, currentWorkout }),
    [saveWorkoutMutation],
  )

  const deleteWorkout = useCallback(
    (workout) => deleteWorkoutMutation.mutateAsync(workout),
    [deleteWorkoutMutation],
  )

  return {
    workouts: Array.isArray(workoutsQuery.data) ? workoutsQuery.data : [],
    isLoading: workoutsQuery.isLoading,
    isError: workoutsQuery.isError,
    error: workoutsQuery.error || null,
    saveWorkout,
    deleteWorkout,
  }
}
