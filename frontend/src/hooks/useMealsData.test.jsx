import { renderHook, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { useMealsData } from './useMealsData'
import { createQueryClient } from '@/lib/query'
import { mockJsonResponse } from '@/test/http'

function createToastMock() {
  return {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  }
}

function createWrapper() {
  const queryClient = createQueryClient()

  return function Wrapper({ children }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  }
}

describe('useMealsData', () => {
  it('loads meals and refreshes query data after saving a recipe', async () => {
    const toast = createToastMock()
    globalThis.fetch = vi
      .fn()
      .mockImplementationOnce(() => mockJsonResponse([{ id: 1, title: 'Pasta' }]))
      .mockImplementationOnce(() => mockJsonResponse([]))
      .mockImplementationOnce(() => mockJsonResponse({ id: 2, title: 'Soup' }, { status: 201 }))
      .mockImplementationOnce(() => mockJsonResponse([
        { id: 1, title: 'Pasta' },
        { id: 2, title: 'Soup' },
      ]))
      .mockImplementationOnce(() => mockJsonResponse([]))

    const { result } = renderHook(() => useMealsData(toast), { wrapper: createWrapper() })

    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.recipes).toEqual([{ id: 1, title: 'Pasta' }])
    expect(result.current.mealPlans).toEqual([])

    await act(async () => {
      await result.current.saveRecipe({ title: 'Soup', ingredients: '', steps: '' }, null)
    })

    await waitFor(() => expect(result.current.recipes).toHaveLength(2))
    expect(result.current.mealPlans).toEqual([])
  })

  it('normalizes meal plan payloads before saving', async () => {
    const toast = createToastMock()
    globalThis.fetch = vi
      .fn()
      .mockImplementationOnce(() => mockJsonResponse([{ id: 1, title: 'Pasta' }]))
      .mockImplementationOnce(() => mockJsonResponse([]))
      .mockImplementationOnce(() => mockJsonResponse({ id: 7, date: '2026-05-15', type: 'dinner' }, { status: 201 }))
      .mockImplementationOnce(() => mockJsonResponse([{ id: 1, title: 'Pasta' }]))
      .mockImplementationOnce(() => mockJsonResponse([{ id: 7, date: '2026-05-15', type: 'dinner' }]))

    const { result } = renderHook(() => useMealsData(toast), { wrapper: createWrapper() })

    await waitFor(() => expect(result.current.isLoading).toBe(false))

    await act(async () => {
      await result.current.savePlan(
        { date: '2026-05-15', type: 'dinner', recipe_id: '1', note: '' },
        null,
      )
    })

    expect(globalThis.fetch).toHaveBeenNthCalledWith(
      3,
      '/api/meal/plans',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          date: '2026-05-15',
          type: 'dinner',
          recipe_id: 1,
          note: '',
        }),
      }),
    )
    await waitFor(() => expect(result.current.mealPlans).toHaveLength(1))
  })

  it('exposes load errors instead of silently rendering an empty kitchen', async () => {
    const toast = createToastMock()
    globalThis.fetch = vi.fn((url) => (
      String(url).includes('/api/meal/recipes')
        ? mockJsonResponse({ error: 'Recipes failed' }, { status: 500 })
        : mockJsonResponse([])
    ))

    const { result } = renderHook(() => useMealsData(toast), { wrapper: createWrapper() })

    await waitFor(() => expect(result.current.isError).toBe(true), { timeout: 3000 })
    expect(result.current.error.message).toBe('Recipes failed')
    expect(result.current.recipes).toEqual([])
  })
})
