import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import type { TopCategoryItem } from '@/types/analytics'
import { formatMoney } from '@/lib/money'
import { CHART } from '@/lib/chartTheme'

interface Props {
  data: TopCategoryItem[]
}

export function TopCategoriesChart({ data }: Props) {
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
      <BarChart data={chartData} layout="vertical" margin={{ top: 5, right: 20, bottom: 5, left: 80 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} />
        <XAxis type="number" tick={{ fontSize: 12 }} stroke={CHART.axis} tickFormatter={formatMoney} width={84} />
        <YAxis type="category" dataKey="category" tick={{ fontSize: 12 }} stroke={CHART.axis} width={70} />
        <Tooltip
          formatter={(value: number) => [formatMoney(value), 'Spend']}
          contentStyle={CHART.tooltip}
        />
        <Bar dataKey="amount" fill={CHART.net} radius={[0, 4, 4, 0]} name="Total spend" />
      </BarChart>
    </ResponsiveContainer>
  )
}
