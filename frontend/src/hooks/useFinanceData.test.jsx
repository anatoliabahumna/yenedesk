import { renderHook, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { useFinanceData } from './useFinanceData'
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

describe('useFinanceData', () => {
  it('loads data and updates local state after a successful mutation', async () => {
    const toast = createToastMock()
    globalThis.fetch = vi
      .fn()
      .mockImplementationOnce(() => mockJsonResponse([{ id: 1, name: 'Rent', kind: 'expense' }]))
      .mockImplementationOnce(() => mockJsonResponse([]))
      .mockImplementationOnce(() => mockJsonResponse({ id: 2, name: 'Food', kind: 'expense' }, { status: 201 }))
      .mockImplementationOnce(() => mockJsonResponse([
        { id: 1, name: 'Rent', kind: 'expense' },
        { id: 2, name: 'Food', kind: 'expense' },
      ]))
      .mockImplementationOnce(() => mockJsonResponse([]))

    const { result } = renderHook(() => useFinanceData(toast), { wrapper: createWrapper() })

    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.categories).toHaveLength(1)

    await act(async () => {
      await result.current.saveCategory({ name: 'Food', kind: 'expense' }, null)
    })

    await waitFor(() => expect(result.current.categories).toHaveLength(2))
    expect(result.current.transactions).toEqual([])
  })

  it('surfaces mutation errors without corrupting local state', async () => {
    const toast = createToastMock()
    globalThis.fetch = vi
      .fn()
      .mockImplementationOnce(() => mockJsonResponse([{ id: 1, name: 'Rent', kind: 'expense' }]))
      .mockImplementationOnce(() => mockJsonResponse([]))
      .mockImplementationOnce(() => mockJsonResponse({ error: 'A record with that value already exists' }, { status: 409 }))

    const { result } = renderHook(() => useFinanceData(toast), { wrapper: createWrapper() })

    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.categories).toEqual([{ id: 1, name: 'Rent', kind: 'expense' }])

    let thrownError = null

    await act(async () => {
      try {
        await result.current.saveCategory({ name: 'Rent', kind: 'expense' }, null)
      } catch (error) {
        thrownError = error
      }
    })

    expect(thrownError.message).toBe('A record with that value already exists')
    expect(result.current.categories).toEqual([{ id: 1, name: 'Rent', kind: 'expense' }])
  })

  it('exposes load errors instead of presenting empty data as success', async () => {
    const toast = createToastMock()
    globalThis.fetch = vi.fn((url) => (
      String(url).includes('/api/finance/categories')
        ? mockJsonResponse({ error: 'Finance failed' }, { status: 500 })
        : mockJsonResponse([])
    ))

    const { result } = renderHook(() => useFinanceData(toast), { wrapper: createWrapper() })

    await waitFor(() => expect(result.current.isError).toBe(true), { timeout: 3000 })
    expect(result.current.error.message).toBe('Finance failed')
    expect(result.current.categories).toEqual([])
  })
})
