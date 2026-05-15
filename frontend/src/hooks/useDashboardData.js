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
    },
    isLoading: true,
    error: null,
  })

  const refresh = useCallback(async (signal) => {
    try {
      setState((currentState) => ({ ...currentState, isLoading: true, error: null }))

      const weekStartForQuery = getWeekStart()
      const weekFrom = getLocalDateString(weekStartForQuery)
      const mealWindowEndForQuery = new Date()
      mealWindowEndForQuery.setDate(mealWindowEndForQuery.getDate() + 7)
      const mealTo = getLocalDateString(mealWindowEndForQuery)
      const todayForMeals = getLocalDateString()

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
          apiJson(
            `/api/finance/transactions?from=${weekFrom}&limit=200`,
            { signal },
            'Failed to load transactions',
          ),
          apiJson(
            `/api/fitness/workouts?from=${weekFrom}&limit=100`,
            { signal },
            'Failed to load workouts',
          ),
          apiJson(
            `/api/meal/plans?from=${todayForMeals}&to=${mealTo}&limit=100`,
            { signal },
            'Failed to load meal plans',
          ),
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

        // ── Sparkline: daily spend Mon→Sun ──
        const dayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
        const dailySpend = dayLabels.map((day, i) => {
          const dayDate = new Date(weekStart)
          dayDate.setDate(weekStart.getDate() + i)
          const dayStr = getLocalDateString(dayDate)
          const total = expenseTransactions
            .filter((t) => {
              const td = parseDateLike(t.date)
              return td ? getLocalDateString(td) === dayStr : false
            })
            .reduce((sum, t) => sum + Number(t.amount || 0), 0)
          return { day, amount: total }
        })

        // ── Heatmap: meals planned Mon→Sun ──
        const mealsByDay = dayLabels.map((_, i) => {
          const dayDate = new Date(weekStart)
          dayDate.setDate(weekStart.getDate() + i)
          const dayStr = getLocalDateString(dayDate)
          return upcomingMeals.some((m) => {
            const md = parseDateLike(m.date)
            return md ? getLocalDateString(md) === dayStr : false
          })
        })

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
            dailySpend,
            mealsByDay,
            workoutTarget: 5,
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
