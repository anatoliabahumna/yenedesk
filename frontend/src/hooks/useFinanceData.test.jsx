import { renderHook, waitFor } from '@testing-library/react'
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { useFinanceData } from './useFinanceData'
import { mockJsonResponse } from '@/test/http'

function createToastMock() {
  return {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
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

    const { result } = renderHook(() => useFinanceData(toast))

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

    const { result } = renderHook(() => useFinanceData(toast))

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
})
