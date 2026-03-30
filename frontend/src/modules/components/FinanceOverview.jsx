import { useMemo } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowDownCircle, ArrowUpCircle, Wallet } from 'lucide-react'
import { SectionCard } from '@/components/app/SectionCard'
import { formatCurrency, formatMonthLabel } from '@/lib/formatters'

const COLORS = ['#0f8aa3', '#1f6b75', '#d5963d', '#588157', '#7c6a9e', '#c56b4f']

export function FinanceOverview({ transactions, categories }) {
  const income = transactions
    .filter((transaction) => transaction.category_kind === 'income')
    .reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0)

  const expense = transactions
    .filter((transaction) => transaction.category_kind === 'expense')
    .reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0)

  const balance = income - expense

  const expensesByCategory = useMemo(
    () =>
      categories
        .filter((category) => category.kind === 'expense')
        .map((category) => {
          const total = transactions
            .filter((transaction) => transaction.category_id === category.id)
            .reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0)

          return { name: category.name, value: total }
        })
        .filter((entry) => entry.value > 0)
        .sort((left, right) => right.value - left.value),
    [categories, transactions],
  )

  const monthlyData = useMemo(() => {
    const months = Array.from({ length: 6 }, (_, index) => {
      const date = new Date()
      date.setMonth(date.getMonth() - (5 - index))
      return {
        key: `${date.getFullYear()}-${date.getMonth()}`,
        label: formatMonthLabel(date),
        income: 0,
        expense: 0,
      }
    })

    const map = new Map(months.map((month) => [month.key, month]))

    transactions.forEach((transaction) => {
      const date = new Date(`${transaction.date}T12:00:00`)
      const key = `${date.getFullYear()}-${date.getMonth()}`
      const month = map.get(key)

      if (!month) return

      const amount = Number(transaction.amount || 0)

      if (transaction.category_kind === 'income') {
        month.income += amount
      } else {
        month.expense += amount
      }
    })

    return months
  }, [transactions])

  return (
    <div className="grid gap-6">
      <div className="grid gap-4 md:grid-cols-3">
        <div className="surface-panel p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Balance</p>
              <p className="mt-2 text-2xl font-semibold text-foreground">{formatCurrency(balance)}</p>
            </div>
            <div className="rounded-2xl bg-primary/10 p-3 text-primary">
              <Wallet className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            {balance >= 0 ? 'Positive cash position across recorded transactions.' : 'Expenses currently exceed income.'}
          </p>
        </div>

        <div className="surface-panel p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Income</p>
              <p className="mt-2 text-2xl font-semibold text-foreground">{formatCurrency(income)}</p>
            </div>
            <div className="rounded-2xl bg-emerald-500/10 p-3 text-emerald-600 dark:text-emerald-400">
              <ArrowUpCircle className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>
          <p className="text-sm text-muted-foreground">All income categories combined.</p>
        </div>

        <div className="surface-panel p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Expenses</p>
              <p className="mt-2 text-2xl font-semibold text-foreground">{formatCurrency(expense)}</p>
            </div>
            <div className="rounded-2xl bg-rose-500/10 p-3 text-rose-600 dark:text-rose-400">
              <ArrowDownCircle className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>
          <p className="text-sm text-muted-foreground">Outflows across all expense categories.</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <SectionCard title="Expense Mix" description="Largest expense categories from recorded transactions.">
          {expensesByCategory.length ? (
            <div className="grid gap-4 lg:grid-cols-[1fr_0.9fr]">
              <div className="h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={expensesByCategory}
                      cx="50%"
                      cy="50%"
                      innerRadius={62}
                      outerRadius={88}
                      paddingAngle={4}
                      dataKey="value"
                      stroke="none"
                    >
                      {expensesByCategory.map((entry, index) => (
                        <Cell key={`cell-${entry.name}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value) => formatCurrency(value)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-3">
                {expensesByCategory.map((entry, index) => (
                  <div
                    key={entry.name}
                    className="flex items-center justify-between rounded-[1rem] border border-border/70 bg-background/80 px-4 py-3"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: COLORS[index % COLORS.length] }}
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
            <div className="surface-muted px-4 py-5 text-sm text-muted-foreground">
              No expense data available yet. Add a few transactions to unlock the overview.
            </div>
          )}
        </SectionCard>

        <SectionCard title="Income vs Expense" description="Six-month comparison based on recorded transactions.">
          <div className="h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148, 163, 184, 0.25)" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} />
                <YAxis axisLine={false} tickLine={false} tickFormatter={(value) => formatCurrency(value)} />
                <Tooltip formatter={(value) => formatCurrency(value)} />
                <Bar dataKey="income" fill="#5a9d73" radius={[8, 8, 0, 0]} />
                <Bar dataKey="expense" fill="#d77a61" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>
    </div>
  )
}
