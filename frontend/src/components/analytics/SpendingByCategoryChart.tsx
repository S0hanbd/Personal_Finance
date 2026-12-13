import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts'
import type { CategoryBreakdown } from '@/types/analytics'
import { formatMoney } from '@/lib/money'
import { CHART, categoryColor } from '@/lib/chartTheme'

interface Props {
  data: CategoryBreakdown[]
}

export function SpendingByCategoryChart({ data }: Props) {
  const chartData = data.map((d) => ({
    ...d,
    amount: parseFloat(d.amount),
  }))

  if (!chartData.length) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        No expense data for this period.
      </div>
    )
  }

  return (
    <ResponsiveContainer width="100%" height={300}>
      <PieChart margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
        <Pie
          data={chartData}
          cx="50%"
          cy="50%"
          innerRadius={60}
          outerRadius={100}
          paddingAngle={2}
          dataKey="amount"
          nameKey="category"
        >
          {chartData.map((entry) => (
            <Cell key={entry.category} fill={categoryColor(entry.category)} />
          ))}
        </Pie>
        <Tooltip
          formatter={(value: number) => [formatMoney(value), 'Amount']}
          contentStyle={CHART.tooltip}
        />
        <Legend />
      </PieChart>
    </ResponsiveContainer>
  )
}
