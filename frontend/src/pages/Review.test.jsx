import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import Review from './Review'
import { renderWithProviders } from '@/test/test-utils'

vi.mock('@/hooks/useReviewData', () => ({
  useReviewData: () => ({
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
    isLoading: false,
    error: null,
    refresh: vi.fn(),
  }),
}))

describe('Review', () => {
  it('renders audit sections without placeholder pull quotes', () => {
    renderWithProviders(<Review />)

    expect(screen.getByRole('heading', { name: 'Review' })).toBeInTheDocument()
    expect(screen.getByText('Completed')).toBeInTheDocument()
    expect(screen.getAllByText('Written')).not.toHaveLength(0)
    expect(screen.getByText('Spent And Ate')).toBeInTheDocument()
    expect(screen.queryByText('Nothing to preview here.')).not.toBeInTheDocument()
  })
})
