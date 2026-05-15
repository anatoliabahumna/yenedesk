import { useCallback, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { apiJson } from '@/lib/api'

const reviewQueryKeys = {
  openTasks: ['review', 'open-tasks'],
  completedTasks: ['review', 'completed-tasks'],
  notes: ['review', 'notes'],
  transactions: ['review', 'transactions'],
  workouts: ['review', 'workouts'],
  mealPlans: ['review', 'meal-plans'],
}

const EMPTY_SUMMARY = {
  spendThisWeek: 0,
  workoutCount: 0,
  workoutMinutes: 0,
  mealsPlanned: 0,
  noteCount: 0,
}

function getWeekRange() {
  const today = new Date()
  const start = new Date(today)
  const day = today.getDay()
  const diffToMonday = day === 0 ? 6 : day - 1
  start.setDate(today.getDate() - diffToMonday)
  start.setHours(0, 0, 0, 0)

  const end = new Date(start)
  end.setDate(start.getDate() + 6)
  end.setHours(23, 59, 59, 999)

  return { start, end }
}

function parseDateLike(value) {
  if (!value) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) {
    return new Date(`${value}T12:00:00`)
  }

  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function isWithinWeek(value, start, end) {
  const parsed = parseDateLike(value)
  return parsed ? parsed >= start && parsed <= end : false
}

function buildReviewState(data) {
  const { start, end } = getWeekRange()
  const openTasks = Array.isArray(data.openTasks) ? data.openTasks : []
  const completedTasks = Array.isArray(data.completedTasks) ? data.completedTasks : []
  const notes = Array.isArray(data.notes) ? data.notes : []
  const transactions = Array.isArray(data.transactions) ? data.transactions : []
  const workouts = Array.isArray(data.workouts) ? data.workouts : []
  const mealPlans = Array.isArray(data.mealPlans) ? data.mealPlans : []

  const carryoverTasks = openTasks.filter((task) => {
    const dueDate = parseDateLike(task.due_date)
    if (dueDate) return dueDate < start

    const createdAt = parseDateLike(task.created_at)
    return createdAt ? createdAt < start : false
  })
  const completedThisWeek = completedTasks.filter((task) =>
    isWithinWeek(task.due_date || task.created_at, start, end),
  )
  const notesThisWeek = notes.filter((note) =>
    isWithinWeek(note.updated_at || note.created_at, start, end),
  )
  const transactionsThisWeek = transactions.filter((transaction) =>
    isWithinWeek(transaction.date, start, end),
  )
  const workoutsThisWeek = workouts.filter((workout) =>
    isWithinWeek(workout.date, start, end),
  )
  const mealsThisWeek = mealPlans.filter((meal) =>
    isWithinWeek(meal.date, start, end),
  )

  const spendThisWeek = transactionsThisWeek
    .filter((transaction) => transaction.category_kind === 'expense')
    .reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0)
  const workoutMinutes = workoutsThisWeek
    .reduce((sum, workout) => sum + Number(workout.duration_minutes || 0), 0)

  return {
    summary: {
      spendThisWeek,
      workoutCount: workoutsThisWeek.length,
      workoutMinutes,
      mealsPlanned: mealsThisWeek.length,
      noteCount: notesThisWeek.length,
    },
    carryoverTasks,
    completedTasks: completedThisWeek.slice(0, 6),
    recentNotes: notesThisWeek.slice(0, 6),
    workouts: workoutsThisWeek.slice(0, 6),
    mealPlans: mealsThisWeek.slice(0, 6),
    transactions: transactionsThisWeek.slice(0, 6),
  }
}

export function useReviewData() {
  const openTasksQuery = useQuery({
    queryKey: reviewQueryKeys.openTasks,
    queryFn: ({ signal }) => apiJson('/api/tasks?completed=false&limit=100', { signal }, 'Failed to load open tasks'),
  })
  const completedTasksQuery = useQuery({
    queryKey: reviewQueryKeys.completedTasks,
    queryFn: ({ signal }) => apiJson('/api/tasks?completed=true&limit=100', { signal }, 'Failed to load completed tasks'),
  })
  const notesQuery = useQuery({
    queryKey: reviewQueryKeys.notes,
    queryFn: ({ signal }) => apiJson('/api/notes', { signal }, 'Failed to load notes'),
  })
  const transactionsQuery = useQuery({
    queryKey: reviewQueryKeys.transactions,
    queryFn: ({ signal }) => apiJson('/api/finance/transactions', { signal }, 'Failed to load transactions'),
  })
  const workoutsQuery = useQuery({
    queryKey: reviewQueryKeys.workouts,
    queryFn: ({ signal }) => apiJson('/api/fitness/workouts', { signal }, 'Failed to load workouts'),
  })
  const mealPlansQuery = useQuery({
    queryKey: reviewQueryKeys.mealPlans,
    queryFn: ({ signal }) => apiJson('/api/meal/plans', { signal }, 'Failed to load meals'),
  })

  const reviewState = useMemo(
    () => buildReviewState({
      openTasks: openTasksQuery.data,
      completedTasks: completedTasksQuery.data,
      notes: notesQuery.data,
      transactions: transactionsQuery.data,
      workouts: workoutsQuery.data,
      mealPlans: mealPlansQuery.data,
    }),
    [
      openTasksQuery.data,
      completedTasksQuery.data,
      notesQuery.data,
      transactionsQuery.data,
      workoutsQuery.data,
      mealPlansQuery.data,
    ],
  )

  const refresh = useCallback(async () => {
    await Promise.all([
      openTasksQuery.refetch(),
      completedTasksQuery.refetch(),
      notesQuery.refetch(),
      transactionsQuery.refetch(),
      workoutsQuery.refetch(),
      mealPlansQuery.refetch(),
    ])
  }, [
    openTasksQuery,
    completedTasksQuery,
    notesQuery,
    transactionsQuery,
    workoutsQuery,
    mealPlansQuery,
  ])

  return {
    summary: reviewState.summary || EMPTY_SUMMARY,
    carryoverTasks: reviewState.carryoverTasks,
    completedTasks: reviewState.completedTasks,
    recentNotes: reviewState.recentNotes,
    workouts: reviewState.workouts,
    mealPlans: reviewState.mealPlans,
    transactions: reviewState.transactions,
    isLoading:
      openTasksQuery.isLoading ||
      completedTasksQuery.isLoading ||
      notesQuery.isLoading ||
      transactionsQuery.isLoading ||
      workoutsQuery.isLoading ||
      mealPlansQuery.isLoading,
    error:
      openTasksQuery.error ||
      completedTasksQuery.error ||
      notesQuery.error ||
      transactionsQuery.error ||
      workoutsQuery.error ||
      mealPlansQuery.error ||
      null,
    refresh,
  }
}
