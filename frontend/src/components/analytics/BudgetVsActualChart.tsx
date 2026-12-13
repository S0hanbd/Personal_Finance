import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts'
import type { BudgetVsActualData } from '@/types/analytics'
import { formatMoney } from '@/lib/money'
import { CHART } from '@/lib/chartTheme'

interface Props {
  data: BudgetVsActualData
}

export function BudgetVsActualChart({ data }: Props) {
  if (!data.has_budget || !data.categories.length) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        {!data.has_budget ? 'No budget set for this month.' : 'No spending data yet.'}
      </div>
    )
  }

  const chartData = data.categories.map((d) => ({
    ...d,
    allocated: parseFloat(d.allocated),
    actual: parseFloat(d.actual),
    variance: parseFloat(d.variance),
  }))

  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} />
        <XAxis dataKey="category" tick={{ fontSize: 12 }} stroke={CHART.axis} />
        <YAxis tick={{ fontSize: 12 }} stroke={CHART.axis} tickFormatter={formatMoney} width={84} />
        <Tooltip
          formatter={(value: number, name: string) => [formatMoney(value), name]}
          contentStyle={CHART.tooltip}
        />
        <Legend />
        <Bar dataKey="allocated" fill={CHART.income} name="Allocated" radius={[4, 4, 0, 0]} />
        <Bar dataKey="actual" fill={CHART.expense} name="Actual" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}
