import { Suspense, lazy, useMemo } from 'react'
import { SectionCard } from '@/components/app/SectionCard'
import { StatStrip } from '@/components/app/StatStrip'
import { Meter } from '@/components/data/Meter'
import { formatCurrency, formatMonthLabel } from '@/lib/formatters'

const ExpenseMixChart = lazy(() => import('./FinanceCharts').then((module) => ({ default: module.ExpenseMixChart })))
const IncomeExpenseChart = lazy(() => import('./FinanceCharts').then((module) => ({ default: module.IncomeExpenseChart })))

export function FinanceOverview({ transactions, categories, summary }) {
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
  const budgetCap = Number(summary?.totals?.budget_total || 0)
  const monthExpense = Number(summary?.totals?.expense ?? thisMonthExpense)
  const projectedExpense = Number(summary?.totals?.projected_expense || 0)
  const burnPace = budgetCap ? Math.min(100, Math.round((projectedExpense / budgetCap) * 100)) : null
  const largestCategoryValue = Math.max(...expensesByCategory.map((category) => category.value), 0)
  const selectedMonth = summary?.month || thisMonthKey
  const monthLength = new Date(Number(selectedMonth.slice(0, 4)), Number(selectedMonth.slice(5, 7)), 0).getDate()
  const today = new Date()
  const isCurrentMonth = selectedMonth === thisMonthKey
  const dayOfMonth = isCurrentMonth ? Math.min(monthLength, today.getDate()) : monthLength
  const remainingDays = Math.max(1, monthLength - dayOfMonth + 1)
  const safePerDay = budgetCap ? Math.max(0, (budgetCap - monthExpense) / remainingDays) : null
  const burnRate = budgetCap ? Math.round((monthExpense / budgetCap) * 100) : null
  const largestCategory = expensesByCategory[0] || null
  const hasMonthlyData = monthlyData.some((month) => month.income > 0 || month.expense > 0)
  const ledgerMetrics = [
    { label: 'Safe per day', value: safePerDay !== null ? formatCurrency(safePerDay) : 'Unset', detail: budgetCap ? `${remainingDays} days left` : 'Set budgets first' },
    { label: 'Burn rate', value: burnRate !== null ? `${burnRate}%` : 'Unset', detail: burnPace !== null ? `${burnPace}% projected` : 'No budget pace' },
    { label: 'Budget cap', value: budgetCap ? formatCurrency(budgetCap) : 'Unset', detail: budgetCap ? `${formatCurrency(Math.max(0, budgetCap - monthExpense))} remaining` : 'No cap set' },
    { label: 'Largest category', value: largestCategory ? largestCategory.name : 'No expenses yet', detail: largestCategory ? formatCurrency(largestCategory.value) : 'Add expense transactions' },
  ]

  return (
    <div className="space-y-6">
      <SectionCard
        title="Accounts Book"
        description="Month spend, burn rate, and largest expense lanes."
        contentClassName="space-y-5"
      >
        <div className="grid gap-5 lg:grid-cols-[minmax(0,0.82fr)_minmax(18rem,1fr)]">
          <div>
            <p className="text-xs uppercase text-muted-foreground">Month spend</p>
            {/* Keep 64px on desktop to preserve the finance stat's visual alignment. */}
            <p className="mt-2 font-data text-5xl font-semibold leading-none text-foreground md:text-[4rem]">
              {formatCurrency(monthExpense)}
            </p>
            <p className="mt-3 text-sm text-muted-foreground">
              {budgetCap ? `${formatCurrency(budgetCap)} budget cap` : 'Set budgets to calculate safe daily pace.'}
            </p>
            <Meter
              className="mt-5"
              label="Burn"
              value={budgetCap ? monthExpense : 0}
              cap={budgetCap || 1}
              pacePercent={burnPace}
              accent="finance"
            />
            <div className="mt-5 divide-y divide-border/70 border-y border-border/70">
              {ledgerMetrics.map((item) => (
                <div key={item.label} className="grid gap-1 py-2 text-sm sm:grid-cols-[8rem_1fr]">
                  <span className="text-muted-foreground">{item.label}</span>
                  <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-data font-semibold text-foreground">{item.value}</span>
                    <span className="text-xs text-muted-foreground">{item.detail}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="space-y-3">
            {expensesByCategory.length ? expensesByCategory.slice(0, 6).map((category) => {
              const percent = largestCategoryValue ? Math.round((category.value / largestCategoryValue) * 100) : 0
              return (
                <div key={category.name} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-medium text-foreground">{category.name}</span>
                    <span className="font-data text-muted-foreground">{formatCurrency(category.value)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface-sunken" aria-hidden="true">
                    <div className="h-full rounded-full bg-sky" style={{ width: `${percent}%` }} />
                  </div>
                </div>
              )
            }) : (
              <p className="rounded-md border border-dashed border-border bg-surface-muted px-4 py-5 text-sm text-muted-foreground">
                Add expense transactions to see category lanes.
              </p>
            )}
          </div>
        </div>
      </SectionCard>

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
          {hasMonthlyData ? (
            <Suspense fallback={<div className="h-[280px] animate-pulse rounded-md bg-muted" />}>
              <IncomeExpenseChart monthlyData={monthlyData} />
            </Suspense>
          ) : (
            <p className="rounded-md border border-dashed border-border px-4 py-4 text-sm text-muted-foreground">
              Add income or expenses to compare month lanes.
            </p>
          )}
        </SectionCard>
      </div>
    </div>
  )
}
