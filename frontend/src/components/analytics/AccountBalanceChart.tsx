import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts'
import type { BalanceHistoryPoint } from '@/types/analytics'
import { formatMoney } from '@/lib/money'
import { CHART, SERIES_COLORS } from '@/lib/chartTheme'

interface Props {
  data: BalanceHistoryPoint[]
}


export function AccountBalanceChart({ data }: Props) {
  if (!data.length) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        No balance data for this period.
      </div>
    )
  }

  // Group by account
  const accounts = [...new Set(data.map((d) => d.account_id))]
  const accountMap = new Map<number, string>()
  data.forEach((d) => accountMap.set(d.account_id, d.account_name))

  // Pivot data: each row has date + balance per account
  const dateMap = new Map<string, { date: string; [key: string]: string | number }>()
  data.forEach((d) => {
    const row = dateMap.get(d.date) || { date: d.date }
    row[d.account_name] = parseFloat(d.balance)
    dateMap.set(d.date, row)
  })
  const chartData = Array.from(dateMap.values()).sort((a, b) => (a.date as string).localeCompare(b.date as string))

  return (
    <ResponsiveContainer width="100%" height={300}>
      <AreaChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} />
        <XAxis dataKey="date" tick={{ fontSize: 12 }} stroke={CHART.axis} />
        <YAxis tick={{ fontSize: 12 }} stroke={CHART.axis} tickFormatter={formatMoney} width={84} />
        <Tooltip
          formatter={(value: number, name: string) => [formatMoney(value), name]}
          contentStyle={CHART.tooltip}
        />
        <Legend />
        {accounts.map((id, idx) => (
          <Area
            key={id}
            type="monotone"
            dataKey={accountMap.get(id)!}
            stackId="1"
            stroke={SERIES_COLORS[idx % SERIES_COLORS.length]}
            fill={SERIES_COLORS[idx % SERIES_COLORS.length]}
            fillOpacity={0.15}
            name={accountMap.get(id)!}
          />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  )
}
