import { renderHook, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { useFitnessData } from './useFitnessData'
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

describe('useFitnessData', () => {
  it('exposes load errors instead of silently rendering an empty activity log', async () => {
    const toast = createToastMock()
    globalThis.fetch = vi.fn(() => mockJsonResponse({ error: 'Fitness failed' }, { status: 500 }))

    const { result } = renderHook(() => useFitnessData(toast), { wrapper: createWrapper() })

    await waitFor(() => expect(result.current.isError).toBe(true), { timeout: 3000 })
    expect(result.current.error.message).toBe('Fitness failed')
    expect(result.current.workouts).toEqual([])
  })
})
