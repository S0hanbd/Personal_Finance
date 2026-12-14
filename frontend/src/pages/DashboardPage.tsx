import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Banknote, Wallet, type LucideIcon } from 'lucide-react'
import Decimal from 'decimal.js'
import { ErrorState } from '@/components/shared/ErrorState'
import { MonthlyIncomeExpenseChart } from '@/components/analytics/MonthlyIncomeExpenseChart'
import { useAccounts } from '@/hooks/useFinanceQueries'
import { useRecentTransactions } from '@/hooks/useTransactions'
import { useCurrentMonthBills } from '@/hooks/useBillsQueries'
import { useMonthlyIncomeExpense } from '@/hooks/useAnalyticsQueries'
import { formatMoney, sumMoney } from '@/lib/money'
import { formatDate, monthRange, toLocalISODate } from '@/lib/date'
import { TYPE_LABELS, amountColor, amountSign } from '@/lib/transactions'
import { cn } from '@/lib/utils'

function Stat({ label, value, hint, isLoading }: { label: string; value: string; hint: string; isLoading: boolean }) {
  return (
    <div className="card flex items-center justify-between gap-3 p-4 sm:block">
      <div>
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="text-xs text-muted-foreground sm:hidden">{hint}</p>
      </div>
      {isLoading
        ? <div className="h-6 w-24 animate-pulse rounded bg-muted sm:mt-2" aria-hidden="true" />
        : <p className="text-lg font-semibold tabular-nums text-foreground sm:mt-1 sm:text-xl">{value}</p>}
      <p className="mt-1 hidden text-xs text-muted-foreground sm:block">{hint}</p>
    </div>
  )
}

function Balance({ icon: Icon, label, amount, children }: { icon: LucideIcon; label: string; amount: Decimal; children: ReactNode }) {
  return (
    <div className="flex items-start gap-4 p-6">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <p className={cn('mt-1 break-words text-3xl font-bold tabular-nums tracking-tight sm:text-4xl', amount.isNegative() ? 'text-danger' : 'text-foreground')}>
          {formatMoney(amount)}
        </p>
        <div className="mt-1 text-sm text-muted-foreground">{children}</div>
      </div>
    </div>
  )
}

export function DashboardPage() {
  // Current month + the 6-month window for the cash-flow chart (local calendar)
  const [range] = useState(() => {
    const now = new Date()
    const { start, end } = monthRange(now.getFullYear(), now.getMonth() + 1)
    return {
      monthKey: start.slice(0, 7),
      chartStart: toLocalISODate(new Date(now.getFullYear(), now.getMonth() - 5, 1)),
      end,
      label: now.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
    }
  })

  const accountsQuery = useAccounts()
  const trendQuery = useMonthlyIncomeExpense({ start_date: range.chartStart, end_date: range.end })
  const recentQuery = useRecentTransactions(6)
  const billsQuery = useCurrentMonthBills()

  const accounts = accountsQuery.data ?? []
  const activeAccounts = accounts.filter((a) => a.status === 'active')
  const totalBalance = sumMoney(activeAccounts.map((a) => a.current_balance))
  const cashAccounts = activeAccounts.filter((a) => a.account_type === 'cash')
  const cashBalance = sumMoney(cashAccounts.map((a) => a.current_balance))

  // Stats and chart share one source, so "net" always matches the chart
  const thisMonth = useMemo(() => {
    const point = trendQuery.data?.find((p) => p.month === range.monthKey)
    return {
      income: new Decimal(point?.income ?? '0'),
      expense: new Decimal(point?.expense ?? '0'),
      net: new Decimal(point?.net ?? '0'),
    }
  }, [trendQuery.data, range.monthKey])

  const unpaidBills = billsQuery.data?.results.filter((o) => o.status === 'unpaid' || o.status === 'overdue') ?? []

  if (!accountsQuery.isLoading && !accountsQuery.isError && accounts.length === 0) {
    return (
      <div className="card mx-auto max-w-md p-8 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Wallet className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-lg font-semibold text-foreground">Add your first account</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Start with the cash in your wallet, a bank account or bKash. Everything else builds on your accounts.
        </p>
        <Link to="/accounts" className="btn-primary mt-5">Add account</Link>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Primary figures */}
      <section aria-live="polite">
        <h1 className="sr-only">Home</h1>
        {accountsQuery.isError ? (
          <div className="card">
            <ErrorState message="Could not load your accounts." onRetry={() => accountsQuery.refetch()} />
          </div>
        ) : accountsQuery.isLoading ? (
          <div className="card h-36 animate-pulse bg-muted" aria-hidden="true" />
        ) : (
          <div className={cn('card grid divide-y divide-border', cashAccounts.length > 0 && 'sm:grid-cols-2 sm:divide-x sm:divide-y-0')}>
            <Balance icon={Wallet} label="Total balance" amount={totalBalance}>
              <Link to="/accounts" className="inline-flex min-h-6 items-center gap-1 hover:text-foreground hover:underline">
                Across {activeAccounts.length} active account{activeAccounts.length === 1 ? '' : 's'}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Balance>
            {cashAccounts.length > 0 && (
              <Balance icon={Banknote} label="Cash balance" amount={cashBalance}>
                <span className="inline-flex min-h-6 items-center">
                  {cashAccounts.length === 1 ? cashAccounts[0].name : `${cashAccounts.length} cash accounts`}
                </span>
              </Balance>
            )}
          </div>
        )}
      </section>

      {/* Three small stats */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <Stat label="Income this month" value={formatMoney(thisMonth.income)} hint={range.label} isLoading={trendQuery.isLoading} />
        <Stat label="Expenses this month" value={formatMoney(thisMonth.expense)} hint={range.label} isLoading={trendQuery.isLoading} />
        <Stat
          label="Bills due this month"
          value={formatMoney(billsQuery.data?.unpaid_total ?? '0')}
          hint={billsQuery.isError ? 'Could not load bills' : unpaidBills.length === 0 ? 'All paid' : `${unpaidBills.length} unpaid`}
          isLoading={billsQuery.isLoading}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        {/* Recent transactions */}
        <section className="card lg:col-span-2" aria-labelledby="recent-title">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <h2 id="recent-title" className="text-sm font-semibold text-foreground">Recent transactions</h2>
            <Link to="/transactions" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
              View all <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          {recentQuery.isError ? (
            <ErrorState message="Could not load recent transactions." onRetry={() => recentQuery.refetch()} />
          ) : recentQuery.isLoading ? (
            <div className="space-y-3 p-4" aria-hidden="true">
              {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-8 animate-pulse rounded bg-muted" />)}
            </div>
          ) : (recentQuery.data ?? []).length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-muted-foreground">
              No transactions yet. Press <kbd className="rounded bg-muted px-1.5 font-mono">E</kbd> or “Record transaction” to add one.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {(recentQuery.data ?? []).map((tx) => (
                <li key={tx.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {tx.description || tx.category_name || tx.income_source_name || TYPE_LABELS[tx.transaction_type]}
                    </p>
                    <p className="text-xs text-muted-foreground">{formatDate(tx.transaction_date)} · {tx.account_name}</p>
                  </div>
                  <p className={cn('shrink-0 text-sm font-semibold tabular-nums', amountColor(tx.transaction_type))}>
                    {amountSign(tx.transaction_type)}{formatMoney(tx.amount)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* One cash-flow chart */}
        <section className="card p-4 lg:col-span-3" aria-labelledby="cashflow-title">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 id="cashflow-title" className="text-sm font-semibold text-foreground">Cash flow, last 6 months</h2>
              <p className="text-xs text-muted-foreground">
                Net this month:{' '}
                <span className={cn('font-semibold tabular-nums', thisMonth.net.isNegative() ? 'text-danger' : 'text-foreground')}>
                  {formatMoney(thisMonth.net)}
                </span>
              </p>
            </div>
            <Link to="/analytics" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
              See all charts <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          {trendQuery.isError ? (
            <ErrorState message="Could not load cash flow." onRetry={() => trendQuery.refetch()} />
          ) : trendQuery.isLoading ? (
            <div className="h-64 animate-pulse rounded bg-muted" aria-hidden="true" />
          ) : (
            <MonthlyIncomeExpenseChart data={trendQuery.data ?? []} />
          )}
        </section>
      </div>
    </div>
  )
}

export default DashboardPage
