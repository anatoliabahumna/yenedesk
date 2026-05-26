import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Review from './Review'
import { renderWithProviders } from '@/test/test-utils'

const reviewMocks = vi.hoisted(() => ({
  useReviewData: vi.fn(),
}))

vi.mock('@/hooks/useReviewData', () => ({
  useReviewData: reviewMocks.useReviewData,
}))

function reviewData(overrides = {}) {
  return {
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
    ...overrides,
  }
}

describe('Review', () => {
  beforeEach(() => {
    reviewMocks.useReviewData.mockReturnValue(reviewData())
  })

  it('renders audit sections without sample pull quotes', () => {
    renderWithProviders(<Review />)

    expect(screen.getByRole('heading', { name: 'Review' })).toBeInTheDocument()
    expect(screen.getByText('Completed')).toBeInTheDocument()
    expect(screen.getAllByText('Written')).not.toHaveLength(0)
    expect(screen.getByText('Spent and ate')).toBeInTheDocument()
    expect(screen.queryByText('Nothing to preview here.')).not.toBeInTheDocument()
  })

  it('announces the loading state', () => {
    reviewMocks.useReviewData.mockReturnValue(reviewData({ isLoading: true }))

    renderWithProviders(<Review />)

    expect(screen.getByRole('status')).toHaveTextContent('Loading weekly review')
  })

  it('announces partial review load errors', () => {
    reviewMocks.useReviewData.mockReturnValue(reviewData({ error: new Error('notes failed') }))

    renderWithProviders(<Review />)

    expect(screen.getByRole('alert')).toHaveTextContent('Some review data could not be loaded')
  })
})
