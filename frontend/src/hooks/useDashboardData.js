import { useCallback, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { apiJson } from '@/lib/api'
import { queryKeys } from '@/lib/query'

const EMPTY_CONTEXT = {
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
}

const EMPTY_WEEKLY = {
  spend: { expense: 0, income: 0, transactionCount: 0 },
  workouts: { count: 0, minutes: 0 },
  mealsLogged: 0,
}

function buildPrioritySections(focusTasks) {
  return {
    now: Array.isArray(focusTasks) ? focusTasks.slice(0, 6) : [],
    later: [],
    done: [],
  }
}

function buildSignals(summary, openLoops) {
  const weekly = summary.weekly || EMPTY_WEEKLY
  const openInbox = Array.isArray(summary.openInbox) ? summary.openInbox : []
  const dailySpend = Array.isArray(summary.dailySpend)
    ? summary.dailySpend.map((point) => ({
        ...point,
        amount: Number(point.expense) || 0,
      }))
    : []
  const mealsByDay = Array.isArray(summary.dailyMealCount)
    ? summary.dailyMealCount.map((point) => Number(point.count) > 0)
    : []

  return {
    inboxPending: Number(openLoops?.unprocessedInbox ?? openInbox.length) || 0,
    spendThisWeek: Number(weekly.spend?.expense) || 0,
    expenseCount: Number(weekly.spend?.transactionCount) || 0,
    workoutCount: Number(weekly.workouts?.count) || 0,
    workoutMinutes: Number(weekly.workouts?.minutes) || 0,
    plannedMeals: Number(weekly.mealsLogged) || 0,
    dailySpend,
    mealsByDay,
    workoutTarget: 5,
  }
}

function normalizeSummary(summary, openLoops) {
  const safeSummary = summary || {}
  const recentNotes = Array.isArray(safeSummary.recentNotes) ? safeSummary.recentNotes : []
  const modules = safeSummary.modules || {}
  const notesModule = modules.notes || {}

  return {
    ...safeSummary,
    context: {
      weather: safeSummary.weather || EMPTY_CONTEXT.weather,
      quote: safeSummary.quote || EMPTY_CONTEXT.quote,
    },
    prioritySections: buildPrioritySections(safeSummary.focusTasks),
    recentNotes,
    dailyNote: notesModule.todayJournal || recentNotes.find((note) => note.kind === 'journal') || recentNotes[0] || null,
    inbox: {
      pending: Array.isArray(safeSummary.openInbox) ? safeSummary.openInbox : [],
      recent: [],
    },
    signals: buildSignals(safeSummary, openLoops),
  }
}

export function useDashboardData() {
  const summaryQuery = useQuery({
    queryKey: queryKeys.dashboardSummary,
    queryFn: ({ signal }) => apiJson('/api/dashboard/summary', { signal }, 'Failed to load dashboard summary'),
  })
  const openLoopsQuery = useQuery({
    queryKey: queryKeys.dashboardOpenLoops,
    queryFn: ({ signal }) => apiJson('/api/dashboard/open-loops', { signal }, 'Failed to load open loops'),
  })

  const summary = useMemo(
    () => normalizeSummary(summaryQuery.data, openLoopsQuery.data),
    [summaryQuery.data, openLoopsQuery.data],
  )

  const refresh = useCallback(async () => {
    await Promise.all([summaryQuery.refetch(), openLoopsQuery.refetch()])
  }, [summaryQuery, openLoopsQuery])

  return {
    summary,
    openLoops: openLoopsQuery.data || {},
    isLoading: summaryQuery.isLoading || openLoopsQuery.isLoading,
    error: summaryQuery.error || openLoopsQuery.error || null,
    refresh,
  }
}
