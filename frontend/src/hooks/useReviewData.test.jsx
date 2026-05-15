import { renderHook, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { useReviewData } from './useReviewData'
import { createQueryClient } from '@/lib/query'
import { mockJsonResponse } from '@/test/http'

function createWrapper() {
  const queryClient = createQueryClient()

  return function Wrapper({ children }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  }
}

describe('useReviewData', () => {
  it('loads review data through queries and derives weekly summary', async () => {
    vi.setSystemTime(new Date('2026-05-15T12:00:00'))
    globalThis.fetch = vi
      .fn()
      .mockImplementationOnce(() => mockJsonResponse([
        { id: 1, content: 'Old task', created_at: '2026-05-01T10:00:00.000Z' },
        { id: 2, content: 'Current task', created_at: '2026-05-14T10:00:00.000Z' },
      ]))
      .mockImplementationOnce(() => mockJsonResponse([
        { id: 3, content: 'Done task', created_at: '2026-05-13T10:00:00.000Z' },
      ]))
      .mockImplementationOnce(() => mockJsonResponse([
        { id: 4, title: 'Weekly note', updated_at: '2026-05-14T10:00:00.000Z' },
      ]))
      .mockImplementationOnce(() => mockJsonResponse([
        { id: 5, amount: 12.5, category_kind: 'expense', date: '2026-05-14' },
        { id: 6, amount: 99, category_kind: 'income', date: '2026-05-14' },
      ]))
      .mockImplementationOnce(() => mockJsonResponse([
        { id: 7, type: 'run', duration_minutes: 30, date: '2026-05-15' },
      ]))
      .mockImplementationOnce(() => mockJsonResponse([
        { id: 8, type: 'dinner', date: '2026-05-16' },
      ]))

    const { result } = renderHook(() => useReviewData(), { wrapper: createWrapper() })

    await waitFor(() => expect(result.current.isLoading).toBe(false))

    expect(result.current.summary).toEqual({
      spendThisWeek: 12.5,
      workoutCount: 1,
      workoutMinutes: 30,
      mealsPlanned: 1,
      noteCount: 1,
    })
    expect(result.current.carryoverTasks).toEqual([
      { id: 1, content: 'Old task', created_at: '2026-05-01T10:00:00.000Z' },
    ])
    expect(result.current.completedTasks).toHaveLength(1)
    expect(result.current.recentNotes).toHaveLength(1)
    expect(result.current.transactions).toHaveLength(2)
  })
})
