import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import type { SpendingTrendPoint } from '@/types/analytics'
import { formatMoney } from '@/lib/money'
import { CHART } from '@/lib/chartTheme'

interface Props {
  data: SpendingTrendPoint[]
}

export function SpendingTrendsChart({ data }: Props) {
  const chartData = data.map((d) => ({
    ...d,
    amount: parseFloat(d.amount),
  }))

  if (!chartData.length) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        No spending data for this period.
      </div>
    )
  }

  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} />
        <XAxis dataKey="date" tick={{ fontSize: 12 }} stroke={CHART.axis} />
        <YAxis tick={{ fontSize: 12 }} stroke={CHART.axis} tickFormatter={formatMoney} width={84} />
        <Tooltip
          formatter={(value: number) => [formatMoney(value), 'Spending']}
          contentStyle={CHART.tooltip}
        />
        <Line
          type="monotone"
          dataKey="amount"
          stroke={CHART.warning}
          strokeWidth={2}
          dot={false}
          name="Spending"
        />
      </LineChart>
    </ResponsiveContainer>
  )
}
