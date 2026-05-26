import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { FinanceOverview } from './FinanceOverview'

vi.mock('./FinanceCharts', () => ({
  ExpenseMixChart: () => <div>Expense chart</div>,
  IncomeExpenseChart: () => <div>Income chart</div>,
}))

const categories = [
  { id: 1, name: 'Food', kind: 'expense' },
  { id: 2, name: 'Rent', kind: 'expense' },
  { id: 3, name: 'Salary', kind: 'income' },
]

const transactions = [
  { id: 1, category_id: 1, category_kind: 'expense', amount: 100, date: '2026-05-02' },
  { id: 2, category_id: 2, category_kind: 'expense', amount: 50, date: '2026-05-03' },
  { id: 3, category_id: 3, category_kind: 'income', amount: 1000, date: '2026-05-01' },
]

function getCategoryLane(name) {
  return screen
    .getAllByText(name)
    .map((label) => label.parentElement?.parentElement)
    .find((row) => row?.querySelector('[aria-hidden="true"]'))
}

describe('FinanceOverview', () => {
  it('renders burn meter and category bars from finance data', () => {
    render(
      <FinanceOverview
        categories={categories}
        transactions={transactions}
        summary={{
          totals: {
            expense: 150,
            budget_total: 300,
            projected_expense: 240,
          },
        }}
      />,
    )

    expect(screen.getByText('Accounts Book')).toBeInTheDocument()
    expect(screen.getAllByText(/\$150/)).not.toHaveLength(0)
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '50')
    const foodRow = getCategoryLane('Food')
    const rentRow = getCategoryLane('Rent')

    expect(foodRow.querySelector('[aria-hidden="true"]').firstChild).toHaveStyle({ width: '100%' })
    expect(rentRow.querySelector('[aria-hidden="true"]').firstChild).toHaveStyle({ width: '50%' })
    expect(screen.queryByLabelText('Food category bar')).not.toBeInTheDocument()
  })
})
