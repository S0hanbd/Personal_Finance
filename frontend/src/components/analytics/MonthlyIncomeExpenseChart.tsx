import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts'
import type { MonthlyTrendPoint } from '@/types/analytics'
import { formatMoney } from '@/lib/money'
import { CHART } from '@/lib/chartTheme'
import { parseLocalDate } from '@/lib/date'

/** '2026-07' → 'Jul 26' */
const monthLabel = (m: string) =>
  parseLocalDate(`${m}-01`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' })

interface Props {
  data: MonthlyTrendPoint[]
}

export function MonthlyIncomeExpenseChart({ data }: Props) {
  const chartData = data.map((d) => ({
    ...d,
    income: parseFloat(d.income),
    expense: parseFloat(d.expense),
    net: parseFloat(d.net),
  }))

  if (!chartData.length) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        No transaction data for this period.
      </div>
    )
  }

  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} />
        <XAxis dataKey="month" tick={{ fontSize: 12 }} stroke={CHART.axis} tickFormatter={monthLabel} />
        <YAxis tick={{ fontSize: 12 }} stroke={CHART.axis} tickFormatter={formatMoney} width={84} />
        <Tooltip
          formatter={(value: number, name: string) => [formatMoney(value), name]}
          contentStyle={CHART.tooltip}
        />
        <Legend />
        <Bar dataKey="income" fill={CHART.income} name="Income" radius={[4, 4, 0, 0]} />
        <Bar dataKey="expense" fill={CHART.expense} name="Expense" radius={[4, 4, 0, 0]} />
        <Line type="monotone" dataKey="net" stroke={CHART.net} strokeWidth={2} name="Net" dot={false} />
      </ComposedChart>
    </ResponsiveContainer>
  )
}
