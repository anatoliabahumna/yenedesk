import { Suspense, lazy, useMemo } from 'react'
import { SectionCard } from '@/components/app/SectionCard'
import { StatStrip } from '@/components/app/StatStrip'
import { formatCurrency, formatMonthLabel } from '@/lib/formatters'

const ExpenseMixChart = lazy(() => import('./FinanceCharts').then((module) => ({ default: module.ExpenseMixChart })))
const IncomeExpenseChart = lazy(() => import('./FinanceCharts').then((module) => ({ default: module.IncomeExpenseChart })))

export function FinanceOverview({ transactions, categories }) {
  const income = transactions
    .filter((t) => t.category_kind === 'income')
    .reduce((sum, t) => sum + Number(t.amount || 0), 0)

  const expense = transactions
    .filter((t) => t.category_kind === 'expense')
    .reduce((sum, t) => sum + Number(t.amount || 0), 0)

  const balance = income - expense

  // This-month figures
  const now = new Date()
  const thisMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

  const thisMonthIncome = transactions
    .filter((t) => t.category_kind === 'income' && (t.date || '').startsWith(thisMonthKey))
    .reduce((sum, t) => sum + Number(t.amount || 0), 0)

  const thisMonthExpense = transactions
    .filter((t) => t.category_kind === 'expense' && (t.date || '').startsWith(thisMonthKey))
    .reduce((sum, t) => sum + Number(t.amount || 0), 0)

  // Last month for comparison
  const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const lastMonthKey = `${lastMonth.getFullYear()}-${String(lastMonth.getMonth() + 1).padStart(2, '0')}`

  const lastMonthExpense = transactions
    .filter((t) => t.category_kind === 'expense' && (t.date || '').startsWith(lastMonthKey))
    .reduce((sum, t) => sum + Number(t.amount || 0), 0)

  const expenseChange = lastMonthExpense > 0
    ? Math.round(((thisMonthExpense - lastMonthExpense) / lastMonthExpense) * 100)
    : null

  const expensesByCategory = useMemo(
    () =>
      categories
        .filter((c) => c.kind === 'expense')
        .map((c) => {
          const total = transactions
            .filter((t) => t.category_id === c.id)
            .reduce((sum, t) => sum + Number(t.amount || 0), 0)
          return { name: c.name, value: total }
        })
        .filter((e) => e.value > 0)
        .sort((a, b) => b.value - a.value),
    [categories, transactions],
  )

  const monthlyData = useMemo(() => {
    const months = Array.from({ length: 6 }, (_, i) => {
      const d = new Date()
      d.setMonth(d.getMonth() - (5 - i))
      return {
        key: `${d.getFullYear()}-${d.getMonth()}`,
        label: formatMonthLabel(d),
        income: 0,
        expense: 0,
      }
    })

    const map = new Map(months.map((m) => [m.key, m]))

    transactions.forEach((t) => {
      const d = new Date(`${t.date}T12:00:00`)
      const key = `${d.getFullYear()}-${d.getMonth()}`
      const month = map.get(key)
      if (!month) return
      const amount = Number(t.amount || 0)
      if (t.category_kind === 'income') month.income += amount
      else month.expense += amount
    })

    return months
  }, [transactions])

  const summaryItems = [
    {
      label: 'Balance',
      value: formatCurrency(balance),
      sub: balance >= 0 ? 'Positive' : 'Negative',
    },
    { label: 'Income', value: formatCurrency(income) },
    { label: 'Expenses', value: formatCurrency(expense) },
    {
      label: 'This Month',
      value: formatCurrency(thisMonthExpense),
      sub: expenseChange !== null
        ? `${expenseChange > 0 ? '+' : ''}${expenseChange}% vs last month`
        : `${formatCurrency(thisMonthIncome)} income`,
    },
  ]

  return (
    <div className="space-y-6">
      <StatStrip items={summaryItems} />

      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <SectionCard title="Expense Mix" description="Largest expense categories.">
          {expensesByCategory.length ? (
            <Suspense fallback={<div className="h-[240px] animate-pulse rounded-md bg-muted" />}>
              <ExpenseMixChart expensesByCategory={expensesByCategory} />
            </Suspense>
          ) : (
            <p className="rounded-lg bg-muted/40 px-4 py-4 text-sm text-muted-foreground">
              Add a few expense transactions to see the breakdown.
            </p>
          )}
        </SectionCard>

        <SectionCard title="Income vs Expense" description="Six-month comparison.">
          <Suspense fallback={<div className="h-[280px] animate-pulse rounded-md bg-muted" />}>
            <IncomeExpenseChart monthlyData={monthlyData} />
          </Suspense>
        </SectionCard>
      </div>
    </div>
  )
}
