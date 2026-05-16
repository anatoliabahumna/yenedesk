import { describe, expect, it } from 'vitest'
import { normalizeDashboardSummary } from './useDashboardData'

describe('normalizeDashboardSummary', () => {
  it('keeps old dashboard fields working when insights are absent', () => {
    const summary = normalizeDashboardSummary(
      {
        weather: { temp: '21°C', condition: 'Clear' },
        focusTasks: [{ id: 1, content: 'Plan' }],
        openInbox: [{ id: 2 }],
        weekly: {
          spend: { expense: 12, income: 0, transactionCount: 1 },
          workouts: { count: 2, minutes: 45 },
          mealsLogged: 3,
        },
        dailySpend: [{ date: '2026-05-15', expense: 12 }],
        dailyMealCount: [{ date: '2026-05-15', count: 1 }],
      },
      { unprocessedInbox: 4 },
    )

    expect(summary.prioritySections.now).toHaveLength(1)
    expect(summary.signals.inboxPending).toBe(4)
    expect(summary.signals.spendThisWeek).toBe(12)
    expect(summary.signals.workoutMinutes).toBe(45)
    expect(summary.signals.plannedMeals).toBe(3)
    expect(summary.recentActivity).toEqual([])
  })

  it('prefers additive v4 insight and artifact fields', () => {
    const summary = normalizeDashboardSummary({
      insights: {
        inbox: { count: 2, sourceBreakdown: { telegram: 2 } },
        finance: { spend7d: 55, burnPct: 44 },
        fitness: { sessions7d: 4, minutes7d: 120 },
        meals: { planned7d: 5 },
      },
      moduleArtifacts: {
        finance: { month: '2026-05', spend: 220, budgetCap: 500 },
      },
      recentActivity: [{ id: 'task-1', title: 'Done', route: '/tasks', module: 'tasks' }],
      weekly: {
        spend: { expense: 12, income: 0, transactionCount: 1 },
        workouts: { count: 1, minutes: 30 },
        mealsLogged: 1,
      },
    })

    expect(summary.signals.inboxPending).toBe(2)
    expect(summary.signals.spendThisWeek).toBe(55)
    expect(summary.signals.workoutCount).toBe(4)
    expect(summary.signals.workoutMinutes).toBe(120)
    expect(summary.signals.plannedMeals).toBe(5)
    expect(summary.moduleArtifacts.finance.budgetCap).toBe(500)
    expect(summary.recentActivity[0].module).toBe('tasks')
  })
})

