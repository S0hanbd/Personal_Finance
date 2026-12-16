import { useState, useCallback } from 'react'
import { toast } from 'sonner'
import { Plus, Search, Filter, Trash2, Pencil, TrendingDown, TrendingUp, ChevronDown, ChevronRight } from 'lucide-react'
import { useTransactions, useDeleteTransaction, type TransactionFilters } from '@/hooks/useTransactions'
import { useAccounts } from '@/hooks/useFinanceQueries'
import { useQuickAdd } from '@/store/quickAddStore'
import { TYPE_LABELS, amountColor, amountSign, isEditable } from '@/lib/transactions'
import { formatDate } from '@/lib/date'
import type { Transaction } from '@/types'
import { ExportButton } from '@/components/shared/ExportButton'
import { exportTransactionsCSV } from '@/hooks/useReportsQueries'
import type { TransactionType } from '@/types'
import { formatMoney } from '@/lib/money'
import { getApiError } from '@/lib/api'
import { DeleteDialog } from '@/components/shared/DeleteDialog'
import { PageHelp } from '@/components/shared/PageHelp'
import { ErrorState } from '@/components/shared/ErrorState'

const TYPE_COLORS: Record<TransactionType, string> = {
  income: 'bg-success/10 text-success border-success/20',
  expense: 'bg-danger/10 text-danger border-danger/20',
  lending: 'bg-warning/10 text-foreground border-warning/30',
  borrowing: 'bg-warning/10 text-foreground border-warning/30',
  loan_repayment: 'bg-muted text-foreground border-border',
  loan_collection: 'bg-success/10 text-success border-success/20',
}

// ── Skeleton row ──────────────────────────────────────────────────────────────
function SkeletonRow() {
  return (
    <tr aria-hidden="true">
      <td className="px-4 py-3"><div className="h-4 w-20 rounded bg-muted animate-pulse" /></td>
      <td className="px-4 py-3"><div className="h-5 w-16 rounded-full bg-muted animate-pulse" /></td>
      <td className="px-4 py-3"><div className="h-4 w-28 rounded bg-muted animate-pulse" /></td>
      <td className="px-4 py-3"><div className="h-4 w-24 rounded bg-muted animate-pulse" /></td>
      <td className="px-4 py-3"><div className="h-4 w-40 rounded bg-muted animate-pulse" /></td>
      <td className="px-4 py-3 text-right"><div className="h-4 w-20 rounded bg-muted animate-pulse ml-auto" /></td>
      <td className="px-4 py-3 text-center"><div className="h-7 w-12 rounded bg-muted animate-pulse mx-auto" /></td>
    </tr>
  )
}

// ── Filter bar ────────────────────────────────────────────────────────────────
interface FilterBarProps {
  filters: TransactionFilters
  onFilterChange: (patch: Partial<TransactionFilters>) => void
  onClear: () => void
  accounts: Array<{ id: number; name: string }>
  hasActiveFilters: boolean
}

const TX_TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'All types' },
  { value: 'income', label: 'Income' },
  { value: 'expense', label: 'Expense' },
  { value: 'transfer', label: 'Transfer' },
  { value: 'lending', label: 'Lent' },
  { value: 'borrowing', label: 'Borrowed' },
  { value: 'loan_repayment', label: 'Repayment' },
  { value: 'loan_collection', label: 'Collected' },
]

function FilterBar({ filters, onFilterChange, onClear, accounts, hasActiveFilters }: FilterBarProps) {
  const [showAdvanced, setShowAdvanced] = useState(false)

  return (
    <div className="rounded-xl border border-border bg-white p-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Search */}
        <div>
          <label htmlFor="tx-search" className="block text-xs font-medium text-muted-foreground mb-1">
            Search
          </label>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none" />
            <input
              id="tx-search"
              data-shortcut-search
              type="search"
              value={filters.search ?? ''}
              onChange={(e) => onFilterChange({ search: e.target.value, page: 1 })}
              placeholder="Search description…"
              autoComplete="off"
              className="w-full h-9 pl-8 pr-3 rounded-lg border border-input bg-background text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
          </div>
        </div>

        {/* Type */}
        <div>
          <label htmlFor="tx-type" className="block text-xs font-medium text-muted-foreground mb-1">
            Type
          </label>
          <select
            id="tx-type"
            value={filters.transaction_type ?? ''}
            onChange={(e) => onFilterChange({ transaction_type: e.target.value, page: 1 })}
            className="w-full h-9 px-3 rounded-lg border border-input bg-background text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {TX_TYPE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Advanced Filters Toggle */}
      <button
        type="button"
        onClick={() => setShowAdvanced(!showAdvanced)}
        className="flex items-center gap-1 mt-3 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
        aria-expanded={showAdvanced}
      >
        {showAdvanced
          ? <ChevronDown size={12} aria-hidden="true" />
          : <ChevronRight size={12} aria-hidden="true" />
        }
        More filters
      </button>

      {showAdvanced && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-border mt-2">
          {/* Account */}
          <div>
            <label htmlFor="tx-account" className="block text-xs font-medium text-muted-foreground mb-1">
              Account
            </label>
            <select
              id="tx-account"
              value={filters.account ?? ''}
              onChange={(e) => onFilterChange({ account: e.target.value, page: 1 })}
              className="w-full h-9 px-3 rounded-lg border border-input bg-background text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <option value="">All accounts</option>
              {accounts.map((a) => (
                <option key={a.id} value={String(a.id)}>{a.name}</option>
              ))}
            </select>
          </div>

          {/* From Date */}
          <div>
            <label htmlFor="tx-start" className="block text-xs font-medium text-muted-foreground mb-1">
              From date
            </label>
            <input
              id="tx-start"
              type="date"
              value={filters.start_date ?? ''}
              onChange={(e) => onFilterChange({ start_date: e.target.value, page: 1 })}
              className="w-full h-9 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
          </div>

          {/* To Date */}
          <div>
            <label htmlFor="tx-end" className="block text-xs font-medium text-muted-foreground mb-1">
              To date
            </label>
            <div className="flex gap-2">
              <input
                id="tx-end"
                type="date"
                value={filters.end_date ?? ''}
                onChange={(e) => onFilterChange({ end_date: e.target.value, page: 1 })}
                className="w-full h-9 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={onClear}
                  title="Clear all filters"
                  className="h-9 px-2.5 rounded-lg border border-border bg-muted/40 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary shrink-0"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Main Page Component ────────────────────────────────────────────────────────
const EMPTY_FILTERS: TransactionFilters = {
  account: '',
  transaction_type: '',
  start_date: '',
  end_date: '',
  search: '',
  page: 1,
}

/** Must match the backend REST_FRAMEWORK PAGE_SIZE; only used for the "x–y of n" label. */
const PAGE_SIZE = 50

function TypeBadge({ type }: { type: TransactionType }) {
  const badgeClass = TYPE_COLORS[type] ?? 'bg-muted text-foreground border-border'
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${badgeClass}`}>
      {type === 'income' && <TrendingUp className="mr-1 h-3 w-3" />}
      {type === 'expense' && <TrendingDown className="mr-1 h-3 w-3" />}
      {TYPE_LABELS[type] ?? type}
    </span>
  )
}

const HELP = [
  ['What is this for?', 'Every income, expense and transfer you have recorded, in one list.'],
  ['How do I add one?', 'Press E, or use Record transaction.'],
  ['How do I find one?', 'Use the filters above the list to narrow it down. Clear all filters brings back the full list.'],
  ['Can I change or remove one?', 'Yes, from the row. Removing a transaction changes the balance of its account.'],
] as const

export function TransactionsPage() {
  const [filters, setFilters] = useState<TransactionFilters>(EMPTY_FILTERS)
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null)
  const openQuickAdd = useQuickAdd((s) => s.open)
  const edit = (tx: Transaction) => openQuickAdd({ editing: tx })

  const { data, isLoading, isError, refetch } = useTransactions(filters)
  const { data: accounts = [] } = useAccounts()
  const deleteMutation = useDeleteTransaction()
  // A removed account can't take writes, so its transactions are not editable.
  const canEdit = (tx: Transaction) =>
    isEditable(tx.transaction_type) && accounts.some((a) => a.id === tx.account)

  const hasActiveFilters = Boolean(
    filters.account || filters.transaction_type || filters.start_date || filters.end_date || filters.search
  )

  const handleFilterChange = useCallback((patch: Partial<TransactionFilters>) => {
    setFilters((prev) => ({ ...prev, ...patch }))
  }, [])

  const handleClearFilters = useCallback(() => {
    setFilters(EMPTY_FILTERS)
  }, [])

  const transactions = data?.results ?? []
  const totalCount = data?.count ?? 0
  const currentPage = filters.page ?? 1
  // Trust the server's next/previous links instead of assuming a page size
  const hasNext = Boolean(data?.next)
  const hasPrev = currentPage > 1
  const rangeStart = totalCount === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1
  const rangeEnd = rangeStart === 0 ? 0 : rangeStart + transactions.length - 1

  const pendingTx = pendingDeleteId !== null
    ? transactions.find((t) => t.id === pendingDeleteId) ?? null
    : null

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Transactions</h1>
          <PageHelp title="transactions" items={HELP} />
        </div>
        <div className="flex items-center gap-2">
          <ExportButton
            options={[
              {
                label: 'Export CSV',
                icon: 'csv',
                onClick: async () => {
                  await exportTransactionsCSV({
                    start_date: filters.start_date,
                    end_date: filters.end_date,
                    transaction_type: filters.transaction_type,
                  })
                },
              },
            ]}
          />
        </div>
      </div>

      {/* Filter Bar */}
      <FilterBar
        filters={filters}
        onFilterChange={handleFilterChange}
        onClear={handleClearFilters}
        accounts={accounts}
        hasActiveFilters={hasActiveFilters}
      />

      {/* Content State Matrix */}
      {isError ? (
        <div className="rounded-xl border border-border bg-white">
          <ErrorState
            title="Failed to load transactions"
            message="There was a problem retrieving your records. Check your connection or try again."
            onRetry={() => refetch()}
          />
        </div>
      ) : !isLoading && transactions.length === 0 ? (
        <div className="rounded-xl border border-border bg-white px-4 py-16">
          <div className="flex flex-col items-center justify-center max-w-sm mx-auto text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground mb-3">
              <Filter className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-foreground">
              {hasActiveFilters ? 'No matching transactions' : 'No transactions recorded yet'}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {hasActiveFilters
                ? 'No transactions matched your filter criteria. Try resetting filters.'
                : 'Start tracking your cashflow by recording your first transaction.'}
            </p>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={handleClearFilters}
                className="mt-4 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted transition"
              >
                Clear filters
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openQuickAdd()}
                className="btn-primary mt-4"
              >
                <Plus className="h-3.5 w-3.5" />
                Record first transaction
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-white overflow-hidden">
          {/* Mobile: card list (amount always visible) */}
          <ul className="md:hidden divide-y divide-border" aria-busy={isLoading}>
            {isLoading
              ? Array.from({ length: 6 }).map((_, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 p-4" aria-hidden="true">
                    <div className="space-y-2">
                      <div className="h-4 w-32 rounded bg-muted animate-pulse" />
                      <div className="h-3 w-24 rounded bg-muted animate-pulse" />
                    </div>
                    <div className="h-4 w-20 rounded bg-muted animate-pulse" />
                  </li>
                ))
              : transactions.map((tx) => (
                  <li key={tx.id} className="flex items-start justify-between gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-foreground truncate">
                        {tx.description || tx.category_name || tx.income_source_name || TYPE_LABELS[tx.transaction_type]}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground truncate">
                        {formatDate(tx.transaction_date)} · {tx.account_name}
                        {(tx.category_name ?? tx.income_source_name) && tx.description
                          ? ` · ${tx.category_name ?? tx.income_source_name}`
                          : ''}
                      </p>
                      <div className="mt-1.5">
                        <TypeBadge type={tx.transaction_type} />
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className={`text-sm font-semibold tabular-nums whitespace-nowrap ${amountColor(tx.transaction_type)}`}>
                        {amountSign(tx.transaction_type)}{formatMoney(tx.amount)}
                      </span>
                      <div className="flex">
                      {canEdit(tx) && (
                        <button
                          type="button"
                          onClick={() => edit(tx)}
                          aria-label={`Edit transaction of ${formatMoney(tx.amount)} on ${formatDate(tx.transaction_date)}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPendingDeleteId(tx.id)}
                        aria-label={`Delete transaction of ${formatMoney(tx.amount)} on ${formatDate(tx.transaction_date)}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-danger/10 hover:text-danger transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                      </div>
                    </div>
                  </li>
                ))}
          </ul>

          {/* Desktop: table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs font-semibold text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 whitespace-nowrap">Date</th>
                  <th scope="col" className="px-4 py-3">Type</th>
                  <th scope="col" className="px-4 py-3">Account</th>
                  <th scope="col" className="px-4 py-3 whitespace-nowrap">Category / source</th>
                  <th scope="col" className="px-4 py-3">Description</th>
                  <th scope="col" className="px-4 py-3 text-right">Amount</th>
                  <th scope="col" className="px-4 py-3 text-center w-24">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-xs">
                {isLoading
                  ? Array.from({ length: 6 }).map((_, i) => <SkeletonRow key={i} />)
                  : transactions.map((tx) => (
                      <tr
                        key={tx.id}
                        className="transition-colors hover:bg-muted/40 focus-within:bg-muted/40"
                      >
                        <td className="px-4 py-3 text-muted-foreground tabular-nums whitespace-nowrap">
                          {formatDate(tx.transaction_date)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <TypeBadge type={tx.transaction_type} />
                        </td>
                        <td className="px-4 py-3 font-medium text-foreground whitespace-nowrap">
                          {tx.account_name}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                          {tx.category_name ?? tx.income_source_name ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground max-w-[220px] truncate" title={tx.description}>
                          {tx.description || <span className="text-muted-foreground/50 italic">None</span>}
                        </td>
                        <td className={`px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap ${amountColor(tx.transaction_type)}`}>
                          {amountSign(tx.transaction_type)}{formatMoney(tx.amount)}
                        </td>
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          {canEdit(tx) && (
                            <button
                              type="button"
                              onClick={() => edit(tx)}
                              title="Edit transaction"
                              aria-label={`Edit transaction of ${formatMoney(tx.amount)} on ${formatDate(tx.transaction_date)}`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPendingDeleteId(tx.id)}
                            title="Delete transaction"
                            aria-label={`Delete transaction of ${formatMoney(tx.amount)} on ${formatDate(tx.transaction_date)}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-danger/10 hover:text-danger transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          {!isLoading && (hasNext || hasPrev) && (
            <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-3 text-xs text-muted-foreground bg-white">
              <span>
                {rangeStart}–{rangeEnd} of {totalCount}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!hasPrev}
                  onClick={() => handleFilterChange({ page: currentPage - 1 })}
                  className="rounded-md border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-40 transition"
                >
                  Previous
                </button>
                <span className="font-medium text-foreground">Page {currentPage}</span>
                <button
                  type="button"
                  disabled={!hasNext}
                  onClick={() => handleFilterChange({ page: currentPage + 1 })}
                  className="rounded-md border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-40 transition"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {pendingTx && (
        <DeleteDialog
          title="Delete transaction?"
          description={`This will permanently delete the ${TYPE_LABELS[pendingTx.transaction_type] ?? pendingTx.transaction_type} of ${formatMoney(pendingTx.amount)} and revert the account balance.`}
          isPending={deleteMutation.isPending}
          onCancel={() => setPendingDeleteId(null)}
          onConfirm={() => {
            deleteMutation.mutate(pendingTx.id, {
              onSuccess: () => {
                setPendingDeleteId(null)
                toast.success('Transaction deleted')
                // Deleting the only row on a later page would leave an empty (404) page
                if (transactions.length === 1 && currentPage > 1) {
                  handleFilterChange({ page: currentPage - 1 })
                }
              },
              onError: (err: unknown) => {
                setPendingDeleteId(null)
                toast.error(getApiError(err, 'Could not delete transaction.'))
              },
            })
          }}
        />
      )}

    </div>
  )
}

export default TransactionsPage
