import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { CalendarDays, Plus, AlertCircle, RefreshCw, X, Calculator } from 'lucide-react'
import { DeleteDialog } from '@/components/shared/DeleteDialog'
import { PageHelp } from '@/components/shared/PageHelp'
import {
  useUpcoming,
  useUpcomingSummary,
  useCreateUpcoming,
  useUpdateUpcoming,
  useDeleteUpcoming,
  usePayUpcoming,
} from '@/hooks/useUpcomingQueries'
import { useActiveAccounts, useExpenseCategories } from '@/hooks/useFinanceQueries'
import { getApiError } from '@/lib/api'
import { useCalculatorInput } from '@/hooks/useCalculatorInput'
import { formatMoney, parseMoney } from '@/lib/money'
import { todayLocal, daysUntil, formatDate } from '@/lib/date'
import { cn } from '@/lib/utils'
import type { UpcomingPayment, UpcomingPriority, UpcomingStatus } from '@/types'

const PRIORITY_CLASS: Record<UpcomingPriority, string> = {
  urgent: 'bg-danger/10 border-danger/20 text-danger',
  high: 'bg-warning/10 border-warning/20 text-warning',
  medium: 'bg-primary/10 border-primary/20 text-primary',
  low: 'bg-muted border-border text-foreground',
}

const STATUS_CLASS: Record<UpcomingStatus, string> = {
  pending: 'bg-warning/10 border-warning/20 text-warning',
  overdue: 'bg-danger/10 border-danger/20 text-danger',
  paid: 'bg-success/10 border-success/20 text-success',
  cancelled: 'bg-muted border-border text-muted-foreground',
}

const FILTERS = [
  { label: 'All', value: '' },
  { label: 'Pending', value: 'pending' },
  { label: 'Overdue', value: 'overdue' },
  { label: 'Paid', value: 'paid' },
  { label: 'Cancelled', value: 'cancelled' },
]

const inputClass =
  'w-full h-9 px-3 rounded-lg border border-input bg-background text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary'

function timeline(dueDate: string): string {
  const days = daysUntil(dueDate)
  if (days < 0) return `Overdue by ${-days} day${days !== -1 ? 's' : ''}`
  if (days === 0) return 'Due today'
  return `Due in ${days} day${days !== 1 ? 's' : ''}`
}

/** Resolve a calculator input (e.g. "9000+9000") to a positive amount, or null. */
function resolveAmount(input: ReturnType<typeof useCalculatorInput>): string | null {
  const raw = input.isExpression ? (input.previewValue ?? input.displayValue) : input.displayValue
  const parsed = parseMoney(raw)
  return parsed.greaterThan(0) ? parsed.toFixed(2) : null
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-md rounded-xl border border-border bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

function FormError({ error }: { error: string | null }) {
  if (!error) return null
  return (
    <div role="alert" className="mt-4 flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
      <AlertCircle className="h-4 w-4 shrink-0" />
      <span>{error}</span>
    </div>
  )
}

function AmountField({ id, label, input }: { id: string; label: string; input: ReturnType<typeof useCalculatorInput> }) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-foreground mb-1">
        {label} <span className="text-destructive">*</span>
      </label>
      <div className="relative">
        <Calculator size={12} className="absolute right-3 top-2.5 text-muted-foreground/50" />
        <input
          id={id}
          type="text"
          inputMode="decimal"
          required
          value={input.displayValue}
          onChange={input.handleChange}
          onBlur={input.handleBlur}
          onKeyDown={input.handleKeyDown}
          className={cn(inputClass, 'pr-9', input.isExpression && 'border-primary/50 ring-1 ring-primary/20')}
        />
      </div>
      {input.isExpression && input.previewValue && (
        <p className="mt-1 text-[11px] font-medium text-primary" role="status" aria-live="polite">
          = {formatMoney(input.previewValue)}
        </p>
      )}
    </div>
  )
}

function FormButtons({ pending, label, onCancel }: { pending: boolean; label: string; onCancel: () => void }) {
  return (
    <div className="flex justify-end gap-2 pt-2 border-t border-border">
      <button
        type="button"
        onClick={onCancel}
        disabled={pending}
        className="rounded-lg border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50 transition"
      >
        Cancel
      </button>
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition"
      >
        {pending ? 'Saving…' : label}
      </button>
    </div>
  )
}

// ── Pay: records an expense; the actual amount may differ from the estimate ──
function PayModal({ item, onClose }: { item: UpcomingPayment; onClose: () => void }) {
  const { data: accounts = [] } = useActiveAccounts()
  const payMutation = usePayUpcoming()
  const [selectedAccountId, setAccountId] = useState('')
  const accountId = selectedAccountId || (accounts[0] ? String(accounts[0].id) : '')
  const amountInput = useCalculatorInput({ initialValue: item.amount })
  const [paymentDate, setPaymentDate] = useState(todayLocal)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const amount = resolveAmount(amountInput)
    if (!accountId) return setError('Please select an account.')
    if (!amount) return setError('Amount must be greater than zero.')
    payMutation.mutate(
      { id: item.id, account_id: Number(accountId), payment_date: paymentDate, amount },
      {
        onSuccess: () => {
          toast.success(`Paid ${item.name}`)
          onClose()
        },
        onError: (err: unknown) => setError(getApiError(err, 'Failed to record payment.')),
      },
    )
  }

  return (
    <Modal title={`Pay: ${item.name}`} onClose={onClose}>
      <FormError error={error} />
      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <AmountField id="pay-amount" label="Amount paid (৳)" input={amountInput} />
        <div>
          <label htmlFor="pay-account" className="block text-xs font-medium text-foreground mb-1">
            From account <span className="text-destructive">*</span>
          </label>
          <select id="pay-account" required value={accountId} onChange={(e) => setAccountId(e.target.value)} className={inputClass}>
            <option value="">Select account</option>
            {accounts.map((a) => (
              <option key={a.id} value={String(a.id)}>
                {a.name} ({formatMoney(a.current_balance)})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="pay-date" className="block text-xs font-medium text-foreground mb-1">
            Payment date
          </label>
          <input id="pay-date" type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className={inputClass} />
        </div>
        <FormButtons pending={payMutation.isPending} label="Record payment" onCancel={onClose} />
      </form>
    </Modal>
  )
}

function NewModal({ onClose }: { onClose: () => void }) {
  const { data: categories = [] } = useExpenseCategories()
  const createMutation = useCreateUpcoming()
  const amountInput = useCalculatorInput()
  const [name, setName] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [priority, setPriority] = useState<UpcomingPriority>('medium')
  const [categoryId, setCategoryId] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const amount = resolveAmount(amountInput)
    if (!name.trim()) return setError('Please enter a name.')
    if (!amount) return setError('Amount must be greater than zero.')
    if (!dueDate) return setError('Please set a due date.')
    createMutation.mutate(
      {
        name: name.trim(),
        amount,
        due_date: dueDate,
        priority,
        category: categoryId ? Number(categoryId) : null,
        description: description.trim(),
      },
      {
        onSuccess: () => onClose(),
        onError: (err: unknown) => setError(getApiError(err, 'Failed to save.')),
      },
    )
  }

  return (
    <Modal title="New upcoming payment" onClose={onClose}>
      <FormError error={error} />
      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div>
          <label htmlFor="up-name" className="block text-xs font-medium text-foreground mb-1">
            What is it for? <span className="text-destructive">*</span>
          </label>
          <input
            id="up-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Semester fee, new phone, insurance"
            className={inputClass}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <AmountField id="up-amount" label="Amount (৳)" input={amountInput} />
          <div>
            <label htmlFor="up-due" className="block text-xs font-medium text-foreground mb-1">
              Due date <span className="text-destructive">*</span>
            </label>
            <input id="up-due" type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputClass} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="up-priority" className="block text-xs font-medium text-foreground mb-1">
              Priority
            </label>
            <select
              id="up-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as UpcomingPriority)}
              className={inputClass}
            >
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
          <div>
            <label htmlFor="up-category" className="block text-xs font-medium text-foreground mb-1">
              Category
            </label>
            <select id="up-category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputClass}>
              <option value="">None</option>
              {categories.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="up-notes" className="block text-xs font-medium text-foreground mb-1">
            Notes
          </label>
          <input id="up-notes" type="text" value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
        </div>
        <FormButtons pending={createMutation.isPending} label="Save" onCancel={onClose} />
      </form>
    </Modal>
  )
}

const HELP = [
  ['What is this for?', 'One-off payments you can see coming: fees, planned purchases and renewals.'],
  ['How do I add one?', 'Use New, and enter what it is and when it is due.'],
  ['What do the due labels mean?', 'Each item says how many days are left, or how many days it is overdue.'],
  ['What does Pay do?', 'It records the payment as an expense on the date you choose. If the final price differs from the estimate, enter the actual amount.'],
] as const

export function UpcomingPage() {
  const [statusFilter, setStatusFilter] = useState('')
  const [isNewOpen, setIsNewOpen] = useState(false)
  const [paying, setPaying] = useState<UpcomingPayment | null>(null)
  const [deleting, setDeleting] = useState<UpcomingPayment | null>(null)

  const { data: items = [], isLoading, isError, refetch } = useUpcoming(statusFilter)
  const { data: summary } = useUpcomingSummary()
  const updateMutation = useUpdateUpcoming()
  const deleteMutation = useDeleteUpcoming()

  const setStatus = (item: UpcomingPayment, status: 'pending' | 'cancelled') =>
    updateMutation.mutate(
      { id: item.id, status },
      { onError: (err: unknown) => toast.error(getApiError(err, 'Failed to update.')) },
    )

  const confirmDelete = () => {
    if (!deleting) return
    deleteMutation.mutate(deleting.id, {
      onSuccess: () => setDeleting(null),
      onError: (err: unknown) => toast.error(getApiError(err, 'Failed to delete.')),
    })
  }

  const pendingCount = summary?.pending_count ?? 0
  const linkButton = 'text-[11px] font-semibold text-muted-foreground hover:text-foreground transition'

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1">
          <h1 className="text-2xl font-bold tracking-tight text-navy">Upcoming</h1>
          <PageHelp title="upcoming" items={HELP} />
        </div>
        <button
          type="button"
          onClick={() => setIsNewOpen(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow hover:bg-primary/90 transition"
        >
          <Plus className="h-4 w-4" /> New
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-xl border border-border bg-white p-5">
          <p className="text-xs font-semibold text-muted-foreground">Still to pay</p>
          <p className="text-2xl font-bold tracking-tight text-foreground tabular-nums mt-1">
            {formatMoney(summary?.total_pending ?? '0.00')}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            {pendingCount} item{pendingCount !== 1 ? 's' : ''}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-white p-5">
          <p className="text-xs font-semibold text-muted-foreground">Paid so far</p>
          <p className="text-2xl font-bold tracking-tight text-success tabular-nums mt-1">
            {formatMoney(summary?.total_paid ?? '0.00')}
          </p>
        </div>
      </div>

      <div className="flex gap-1.5 flex-wrap" role="group" aria-label="Filter by status">
        {FILTERS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            aria-pressed={statusFilter === opt.value}
            onClick={() => setStatusFilter(opt.value)}
            className={cn(
              'rounded-lg px-2.5 py-1 text-xs font-semibold transition',
              statusFilter === opt.value
                ? 'bg-primary text-primary-foreground'
                : 'border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {isError ? (
        <div role="alert" className="flex flex-col items-center rounded-xl border border-destructive/20 bg-destructive/5 p-10 text-center">
          <AlertCircle className="h-8 w-8 text-destructive mb-2" />
          <h3 className="text-sm font-semibold text-foreground">Failed to load upcoming payments</h3>
          <button
            type="button"
            onClick={() => refetch()}
            className="mt-4 inline-flex items-center gap-2 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted transition"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      ) : isLoading ? (
        <div className="rounded-xl border border-border bg-white p-6 space-y-4 animate-pulse">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-4 w-full bg-muted rounded" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center rounded-xl border border-border bg-white p-12 text-center">
          <CalendarDays className="h-10 w-10 text-muted-foreground mb-3 opacity-50" />
          <h3 className="text-sm font-semibold text-foreground">Nothing upcoming</h3>
          <p className="text-xs text-muted-foreground mt-1 max-w-sm">
            Add a fee, renewal or purchase you are planning, so it shows up before it is due.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 font-semibold text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3">Item</th>
                <th scope="col" className="px-4 py-3">Due</th>
                <th scope="col" className="px-4 py-3">Priority</th>
                <th scope="col" className="px-4 py-3 text-right">Amount</th>
                <th scope="col" className="px-4 py-3 text-center">Status</th>
                <th scope="col" className="px-4 py-3 text-right">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((item) => {
                const isOpen = item.status === 'pending' || item.status === 'overdue'
                return (
                  <tr key={item.id} className="hover:bg-muted/40 transition">
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{item.name}</p>
                      <p className="text-[11px] text-muted-foreground line-clamp-1">
                        {[item.category_name, item.description].filter(Boolean).join(' · ')}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-foreground">{formatDate(item.due_date)}</p>
                      {isOpen && (
                        <p className={cn('text-[10px]', item.status === 'overdue' ? 'text-danger font-semibold' : 'text-muted-foreground')}>
                          {timeline(item.due_date)}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className={cn('inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize', PRIORITY_CLASS[item.priority])}>
                        {item.priority}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-foreground tabular-nums">{formatMoney(item.amount)}</td>
                    <td className="px-4 py-3 text-center">
                      <span className={cn('inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize', STATUS_CLASS[item.status])}>
                        {item.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-3">
                        {isOpen && (
                          <>
                            <button
                              type="button"
                              onClick={() => setPaying(item)}
                              className="rounded-lg bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground hover:bg-primary/90 transition"
                            >
                              Pay
                            </button>
                            <button type="button" onClick={() => setStatus(item, 'cancelled')} className={linkButton}>
                              Cancel
                            </button>
                          </>
                        )}
                        {item.status === 'cancelled' && (
                          <button type="button" onClick={() => setStatus(item, 'pending')} className={linkButton}>
                            Reopen
                          </button>
                        )}
                        {item.status !== 'paid' && (
                          <button type="button" onClick={() => setDeleting(item)} className={cn(linkButton, 'hover:text-destructive')}>
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {paying && <PayModal item={paying} onClose={() => setPaying(null)} />}
      {isNewOpen && <NewModal onClose={() => setIsNewOpen(false)} />}
      {deleting && (
        <DeleteDialog
          title="Delete upcoming payment?"
          description={`This permanently deletes "${deleting.name}" (${formatMoney(deleting.amount)}).`}
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
          isPending={deleteMutation.isPending}
        />
      )}
    </div>
  )
}

export default UpcomingPage
