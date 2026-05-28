import { fireEvent, screen } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Finance from './Finance'
import { createQueryClient } from '@/lib/query'
import { mockJsonResponse } from '@/test/http'
import { renderWithProviders } from '@/test/test-utils'
import { TransactionList } from './components/TransactionList'

const fetchData = vi.fn()
const financeMocks = vi.hoisted(() => ({
  useFinanceData: vi.fn(),
}))

vi.mock('@/hooks/useFinanceData', () => ({
  useFinanceData: financeMocks.useFinanceData,
}))

function financeData(overrides = {}) {
  return {
    categories: [],
    transactions: [],
    isLoading: false,
    isError: true,
    error: new Error('Finance failed'),
    fetchData,
    saveCategory: vi.fn(),
    saveTransaction: vi.fn(),
    deleteItem: vi.fn(),
    ...overrides,
  }
}

describe('Finance', () => {
  beforeEach(() => {
    fetchData.mockClear()
    financeMocks.useFinanceData.mockReturnValue(financeData())
  })

  afterEach(() => {
    delete window.__YENEDESK_CONFIG__
  })

  it('announces the loading state', () => {
    const queryClient = createQueryClient()
    financeMocks.useFinanceData.mockReturnValue(financeData({
      isLoading: true,
      isError: false,
      error: null,
    }))

    renderWithProviders(
      <QueryClientProvider client={queryClient}>
        <Finance />
      </QueryClientProvider>,
    )

    expect(screen.getByRole('status')).toHaveTextContent('Loading finance')
  })

  it('offers a retry action when finance data fails to load', async () => {
    const queryClient = createQueryClient()

    renderWithProviders(
      <QueryClientProvider client={queryClient}>
        <Finance />
      </QueryClientProvider>,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Finance data failed to load')

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(fetchData).toHaveBeenCalledTimes(1)
  })

  it('uses row-specific transaction action labels', () => {
    renderWithProviders(
      <TransactionList
        transactions={[{
          id: 1,
          category_name: 'Groceries',
          category_kind: 'expense',
          amount: 42,
          date: '2026-05-20',
          note: 'Weekly shop',
        }]}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onNew={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: 'Edit transaction Weekly shop' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete transaction Weekly shop' })).toBeInTheDocument()
  })

  it('hides recurring finance controls when disabled by runtime config', async () => {
    window.__YENEDESK_CONFIG__ = { features: { recurrence: false } }
    const fetchMock = vi.fn(() => mockJsonResponse({ sentence: 'No spend yet.', totals: {} }))
    vi.stubGlobal('fetch', fetchMock)
    const queryClient = createQueryClient()
    financeMocks.useFinanceData.mockReturnValue(financeData({
      categories: [],
      transactions: [],
      isError: false,
      error: null,
    }))

    renderWithProviders(
      <QueryClientProvider client={queryClient}>
        <Finance />
      </QueryClientProvider>,
    )

    expect(screen.queryByRole('tab', { name: 'Recurring' })).not.toBeInTheDocument()
    expect(screen.getByText('Recurring finance rules are unavailable during the cloud beta.')).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/finance/recurring')).toBe(false)
  })
})
