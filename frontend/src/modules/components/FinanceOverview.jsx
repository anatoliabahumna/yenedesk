import { useMemo } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { SectionCard } from '@/components/app/SectionCard'
import { StatStrip } from '@/components/app/StatStrip'
import { formatCurrency, formatMonthLabel } from '@/lib/formatters'

const COLORS = ['#0f8aa3', '#1f6b75', '#d5963d', '#588157', '#7c6a9e', '#c56b4f']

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
            <div className="grid gap-4 lg:grid-cols-[1fr_0.9fr]">
              <div className="h-[240px] min-w-0">
                <ResponsiveContainer
                  width="100%"
                  height="100%"
                  minWidth={1}
                  minHeight={1}
                  initialDimension={{ width: 1, height: 240 }}
                >
                  <PieChart>
                    <Pie
                      data={expensesByCategory}
                      cx="50%"
                      cy="50%"
                      innerRadius={58}
                      outerRadius={82}
                      paddingAngle={4}
                      dataKey="value"
                      stroke="none"
                    >
                      {expensesByCategory.map((entry, i) => (
                        <Cell key={`cell-${entry.name}`} fill={COLORS[i % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => formatCurrency(v)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2">
                {expensesByCategory.map((entry, i) => (
                  <div
                    key={entry.name}
                    className="flex items-center justify-between rounded-lg border border-border/60 bg-background/80 px-3 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: COLORS[i % COLORS.length] }}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-medium text-foreground">{entry.name}</span>
                    </div>
                    <span className="text-sm text-muted-foreground">{formatCurrency(entry.value)}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="rounded-lg bg-muted/40 px-4 py-4 text-sm text-muted-foreground">
              Add a few expense transactions to see the breakdown.
            </p>
          )}
        </SectionCard>

        <SectionCard title="Income vs Expense" description="Six-month comparison.">
          <div className="h-[280px] min-w-0">
            <ResponsiveContainer
              width="100%"
              height="100%"
              minWidth={1}
              minHeight={1}
              initialDimension={{ width: 1, height: 280 }}
            >
              <BarChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148, 163, 184, 0.25)" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} />
                <YAxis axisLine={false} tickLine={false} tickFormatter={(v) => formatCurrency(v)} />
                <Tooltip formatter={(v) => formatCurrency(v)} />
                <Bar dataKey="income" fill="#5a9d73" radius={[6, 6, 0, 0]} />
                <Bar dataKey="expense" fill="#d77a61" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>
    </div>
  )
}
