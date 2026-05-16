import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatCurrency } from '@/lib/formatters'

const COLORS = ['#0f8aa3', '#1f6b75', '#d5963d', '#588157', '#7c6a9e', '#c56b4f']

export function ExpenseMixChart({ expensesByCategory }) {
  return (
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
            <Tooltip formatter={(value) => formatCurrency(value)} />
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
  )
}

export function IncomeExpenseChart({ monthlyData }) {
  return (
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
          <YAxis axisLine={false} tickLine={false} tickFormatter={(value) => formatCurrency(value)} />
          <Tooltip formatter={(value) => formatCurrency(value)} />
          <Bar dataKey="income" fill="#5a9d73" radius={[6, 6, 0, 0]} />
          <Bar dataKey="expense" fill="#d77a61" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
