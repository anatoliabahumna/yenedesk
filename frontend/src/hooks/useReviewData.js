import { useCallback, useEffect, useState } from 'react'
import { apiJson } from '@/lib/api'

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

export function useReviewData(toast) {
  const [state, setState] = useState({
    summary: {
      spendThisWeek: 0,
      workoutCount: 0,
      workoutMinutes: 0,
      mealsPlanned: 0,
      noteCount: 0,
    },
    carryoverTasks: [],
    completedTasks: [],
    recentNotes: [],
    workouts: [],
    mealPlans: [],
    transactions: [],
    isLoading: true,
    error: null,
  })

  const refresh = useCallback(async (signal) => {
    try {
      setState((current) => ({ ...current, isLoading: true, error: null }))

      const [openTasks, completedTasks, notes, transactions, workouts, mealPlans] =
        await Promise.all([
          apiJson('/api/tasks?completed=false&limit=100', { signal }, 'Failed to load open tasks'),
          apiJson('/api/tasks?completed=true&limit=100', { signal }, 'Failed to load completed tasks'),
          apiJson('/api/notes', { signal }, 'Failed to load notes'),
          apiJson('/api/finance/transactions', { signal }, 'Failed to load transactions'),
          apiJson('/api/fitness/workouts', { signal }, 'Failed to load workouts'),
          apiJson('/api/meal/plans', { signal }, 'Failed to load meals'),
        ])

      const { start, end } = getWeekRange()
      const carryoverTasks = (openTasks || []).filter((task) => {
        const dueDate = parseDateLike(task.due_date)
        if (dueDate) return dueDate < start

        const createdAt = parseDateLike(task.created_at)
        return createdAt ? createdAt < start : false
      })
      const completedThisWeek = (completedTasks || []).filter((task) =>
        isWithinWeek(task.due_date || task.created_at, start, end),
      )
      const notesThisWeek = (notes || []).filter((note) =>
        isWithinWeek(note.updated_at || note.created_at, start, end),
      )
      const transactionsThisWeek = (transactions || []).filter((transaction) =>
        isWithinWeek(transaction.date, start, end),
      )
      const workoutsThisWeek = (workouts || []).filter((workout) =>
        isWithinWeek(workout.date, start, end),
      )
      const mealsThisWeek = (mealPlans || []).filter((meal) =>
        isWithinWeek(meal.date, start, end),
      )

      const spendThisWeek = transactionsThisWeek
        .filter((transaction) => transaction.category_kind === 'expense')
        .reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0)
      const workoutMinutes = workoutsThisWeek
        .reduce((sum, workout) => sum + Number(workout.duration_minutes || 0), 0)

      setState({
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
        isLoading: false,
        error: null,
      })
    } catch (error) {
      if (error.name === 'AbortError') return

      setState((current) => ({
        ...current,
        isLoading: false,
        error,
      }))
      toast.error('Review load failed', error.message)
    }
  }, [toast])

  useEffect(() => {
    const controller = new AbortController()
    refresh(controller.signal)
    return () => controller.abort()
  }, [refresh])

  return {
    ...state,
    refresh,
  }
}
