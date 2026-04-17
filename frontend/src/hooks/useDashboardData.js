import { useCallback, useEffect, useState } from 'react'
import { apiJson } from '@/lib/api'

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function parseDateLike(value) {
  if (!value) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) {
    return new Date(`${value}T12:00:00`)
  }

  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function getWeekStart() {
  const today = new Date()
  const start = new Date(today)
  const day = today.getDay()
  const diffToMonday = day === 0 ? 6 : day - 1
  start.setDate(today.getDate() - diffToMonday)
  start.setHours(0, 0, 0, 0)
  return start
}

function isWithinWindow(value, start, end) {
  const parsed = parseDateLike(value)
  return parsed ? parsed >= start && parsed <= end : false
}

function taskSortScore(task, today) {
  const dueDate = parseDateLike(task.due_date)
  const startOfToday = new Date(`${today}T00:00:00`)

  if (task.type === 'focus') return 0
  if (dueDate && dueDate < startOfToday) return 1
  if (dueDate && getLocalDateString(dueDate) === today) return 2
  if (dueDate) return 3
  return 4
}

function buildPrioritySections(tasks, completedTasks) {
  const today = getLocalDateString()
  const sortedTasks = [...tasks].sort((left, right) => {
    const scoreDiff = taskSortScore(left, today) - taskSortScore(right, today)
    if (scoreDiff !== 0) return scoreDiff

    const leftDate = parseDateLike(left.due_date || left.created_at)?.getTime() || 0
    const rightDate = parseDateLike(right.due_date || right.created_at)?.getTime() || 0
    return leftDate - rightDate
  })

  const now = []
  const later = []

  sortedTasks.forEach((task) => {
    const dueDate = parseDateLike(task.due_date)
    const isToday = dueDate ? getLocalDateString(dueDate) === today : false
    const isPastDue = dueDate ? dueDate < new Date(`${today}T00:00:00`) : false
    const belongsInNow = task.type === 'focus' || isToday || isPastDue

    if (belongsInNow && now.length < 6) {
      now.push(task)
      return
    }

    if (later.length < 8) {
      later.push(task)
    }
  })

  return {
    now,
    later,
    done: completedTasks.slice(0, 4),
  }
}

function buildDailySeries(windowDays, startOffsetDays, extractDate, extractValue, items) {
  const base = new Date()
  base.setHours(0, 0, 0, 0)
  base.setDate(base.getDate() + startOffsetDays)

  const buckets = []
  const index = new Map()
  for (let offset = 0; offset < windowDays; offset += 1) {
    const day = new Date(base)
    day.setDate(base.getDate() + offset)
    const key = getLocalDateString(day)
    const bucket = { date: key, value: 0 }
    buckets.push(bucket)
    index.set(key, bucket)
  }

  items.forEach((item) => {
    const parsed = parseDateLike(extractDate(item))
    if (!parsed) return
    const key = getLocalDateString(parsed)
    const bucket = index.get(key)
    if (bucket) bucket.value += Number(extractValue(item) || 0)
  })

  return buckets
}

function buildEmptySeries(windowDays, startOffsetDays) {
  return buildDailySeries(windowDays, startOffsetDays, () => null, () => 0, [])
}

export function useDashboardData() {
  const [state, setState] = useState({
    context: {
      weather: {
        location: '',
        temp: '—',
        condition: 'Unavailable',
      },
      quote: {
        text: '',
        author: '',
        source: '',
        sourceUrl: '',
      },
    },
    prioritySections: { now: [], later: [], done: [] },
    recentNotes: [],
    dailyNote: null,
    inbox: { pending: [], recent: [] },
    signals: {
      inboxPending: 0,
      spendThisWeek: 0,
      expenseCount: 0,
      workoutCount: 0,
      workoutMinutes: 0,
      plannedMeals: 0,
      series: {
        spend: buildEmptySeries(14, -13),
        workouts: buildEmptySeries(14, -13),
        meals: buildEmptySeries(7, 0),
        inbox: buildEmptySeries(14, -13),
      },
    },
    isLoading: true,
    error: null,
  })

  const refresh = useCallback(async (signal) => {
    try {
      setState((currentState) => ({ ...currentState, isLoading: true, error: null }))

      const [
        dashboardContextResult,
        openTasksResult,
        completedTasksResult,
        notesResult,
        inboxResult,
        transactionsResult,
        workoutsResult,
        mealsResult,
      ] =
        await Promise.allSettled([
          apiJson('/api/dashboard/context', { signal }, 'Failed to load dashboard context'),
          apiJson('/api/tasks?completed=false&limit=24', { signal }, 'Failed to load tasks'),
          apiJson('/api/tasks?completed=true&limit=12', { signal }, 'Failed to load completed tasks'),
          apiJson('/api/notes', { signal }, 'Failed to load notes'),
          apiJson('/api/inbox', { signal }, 'Failed to load inbox'),
          apiJson('/api/finance/transactions', { signal }, 'Failed to load transactions'),
          apiJson('/api/fitness/workouts', { signal }, 'Failed to load workouts'),
          apiJson('/api/meal/plans', { signal }, 'Failed to load meal plans'),
        ])

      setState((currentState) => {
        const hasCoreError =
          openTasksResult.status === 'rejected' ||
          notesResult.status === 'rejected' ||
          inboxResult.status === 'rejected'

        const context = dashboardContextResult.status === 'fulfilled'
          ? {
              weather: dashboardContextResult.value?.weather || currentState.context.weather,
              quote: dashboardContextResult.value?.quote || currentState.context.quote,
            }
          : currentState.context
        const openTasks = openTasksResult.status === 'fulfilled' ? openTasksResult.value : []
        const completedTasks = completedTasksResult.status === 'fulfilled' ? completedTasksResult.value : []
        const notes = notesResult.status === 'fulfilled' ? notesResult.value : currentState.recentNotes
        const inbox = inboxResult.status === 'fulfilled'
          ? {
              pending: Array.isArray(inboxResult.value.pending) ? inboxResult.value.pending : [],
              recent: Array.isArray(inboxResult.value.recent) ? inboxResult.value.recent : [],
            }
          : currentState.inbox
        const transactions = transactionsResult.status === 'fulfilled' ? transactionsResult.value : []
        const workouts = workoutsResult.status === 'fulfilled' ? workoutsResult.value : []
        const meals = mealsResult.status === 'fulfilled' ? mealsResult.value : []

        const weekStart = getWeekStart()
        const weekEnd = new Date(weekStart)
        weekEnd.setDate(weekStart.getDate() + 6)
        weekEnd.setHours(23, 59, 59, 999)
        const today = getLocalDateString()
        const mealWindowEnd = new Date()
        mealWindowEnd.setDate(mealWindowEnd.getDate() + 7)
        mealWindowEnd.setHours(23, 59, 59, 999)

        const expenseTransactions = transactions.filter(
          (transaction) =>
            transaction.category_kind === 'expense' && isWithinWindow(transaction.date, weekStart, weekEnd),
        )
        const weeklyWorkouts = workouts.filter((workout) =>
          isWithinWindow(workout.date, weekStart, weekEnd),
        )
        const upcomingMeals = meals.filter((meal) => {
          const parsed = parseDateLike(meal.date)
          return parsed ? parsed >= new Date(`${today}T00:00:00`) && parsed <= mealWindowEnd : false
        })
        const recentNotes = (Array.isArray(notes) ? notes : []).slice(0, 5)
        const dailyNote = recentNotes.find((note) => note.kind === 'journal') || recentNotes[0] || null

        const expenseTransactionsForSeries = transactions.filter((t) => t.category_kind === 'expense')
        const spendSeries = buildDailySeries(
          14,
          -13,
          (t) => t.date,
          (t) => Number(t.amount || 0),
          expenseTransactionsForSeries,
        )
        const workoutSeries = buildDailySeries(
          14,
          -13,
          (w) => w.date,
          (w) => Number(w.duration_minutes || 0),
          workouts,
        )
        const mealSeries = buildDailySeries(
          7,
          0,
          (m) => m.date,
          () => 1,
          meals,
        )
        const inboxItemsAll = [...inbox.pending, ...inbox.recent]
        const inboxSeries = buildDailySeries(
          14,
          -13,
          (i) => i.created_at,
          () => 1,
          inboxItemsAll,
        )

        return {
          context,
          prioritySections: buildPrioritySections(openTasks, completedTasks),
          recentNotes,
          dailyNote,
          inbox,
          signals: {
            inboxPending: inbox.pending.length,
            spendThisWeek: expenseTransactions.reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0),
            expenseCount: expenseTransactions.length,
            workoutCount: weeklyWorkouts.length,
            workoutMinutes: weeklyWorkouts.reduce((sum, workout) => sum + Number(workout.duration_minutes || 0), 0),
            plannedMeals: upcomingMeals.length,
            series: {
              spend: spendSeries,
              workouts: workoutSeries,
              meals: mealSeries,
              inbox: inboxSeries,
            },
          },
          isLoading: false,
          error: hasCoreError ? new Error('Some dashboard data could not be loaded.') : null,
        }
      })
    } catch (error) {
      if (error.name === 'AbortError') return

      setState((currentState) => ({
        ...currentState,
        isLoading: false,
        error,
      }))
    }
  }, [])

  useEffect(() => {
    const abortController = new AbortController()
    refresh(abortController.signal)

    return () => abortController.abort()
  }, [refresh])

  return {
    ...state,
    refresh,
  }
}
