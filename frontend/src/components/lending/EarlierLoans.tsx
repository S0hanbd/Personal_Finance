import { useState } from 'react'
import { toast } from 'sonner'
import { Check, Pencil, Plus, Trash2 } from 'lucide-react'
import { DeleteDialog } from '@/components/shared/DeleteDialog'
import { Modal } from '@/components/ui/Modal'
import { MoneyInput } from '@/components/ui/MoneyInput'
import { useCalculatorInput } from '@/hooks/useCalculatorInput'
import { useDeleteEarlierLoan, usePeople, useSaveEarlierLoan } from '@/hooks/useLendingQueries'
import { getApiError } from '@/lib/api'
import { formatDate } from '@/lib/date'
import { formatMoney, parseMoney } from '@/lib/money'
import { cn } from '@/lib/utils'
import type { LoanRecord, LoanType } from '@/types'

const TYPES: { value: LoanType; label: string }[] = [
  { value: 'lent', label: 'I lent' },
  { value: 'borrowed', label: 'I borrowed' },
]

const ICON_BUTTON = 'inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors'

/** Add or edit a loan from before tracking started. It never creates a transaction. */
function EarlierLoanForm({ loan, onClose }: { loan: LoanRecord | null; onClose: () => void }) {
  const { data: people = [] } = usePeople()
  const save = useSaveEarlierLoan()
  const amount = useCalculatorInput({ initialValue: loan?.initial_amount })
  const [loanType, setLoanType] = useState<LoanType>(loan?.loan_type ?? 'lent')
  const [personName, setPersonName] = useState(loan?.person_name ?? '')
  const [dueDate, setDueDate] = useState(loan?.due_date ?? '')
  const [notes, setNotes] = useState(loan?.notes ?? '')
  const [error, setError] = useState<string | null>(null)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const value = parseMoney(amount.resolvedValue)
    if (!personName.trim()) return setError('Enter a name.')
    if (value.lte(0)) return setError('Enter an amount above 0.')
    setError(null)
    save.mutate(
      {
        id: loan?.id,
        person_name: personName.trim(),
        loan_type: loanType,
        amount: value.toFixed(2),
        due_date: dueDate || null,
        notes: notes.trim(),
      },
      {
        onSuccess: () => { toast.success('Loan saved'); onClose() },
        onError: (err) => setError(getApiError(err)),
      },
    )
  }

  return (
    <Modal title={loan ? 'Edit earlier loan' : 'Add earlier loan'} description="Your account balances won’t change." onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <p className="rounded-lg bg-danger/10 p-3 text-sm text-danger" role="alert">{error}</p>}
        <fieldset>
          <legend className="sr-only">Type</legend>
          <div className="grid grid-cols-2 gap-2">
            {TYPES.map(({ value, label }) => (
              <label
                key={value}
                className={cn(
                  'flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border text-sm font-medium',
                  loanType === value ? 'border-primary bg-primary text-white' : 'border-border bg-white hover:bg-muted',
                )}
              >
                <input type="radio" name="loan-type" value={value} checked={loanType === value} onChange={() => setLoanType(value)} className="accent-white" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor="earlier-person" className="label">{loanType === 'lent' ? 'To' : 'From'}</label>
          <input id="earlier-person" className="input" list="earlier-people" autoComplete="off" maxLength={100} required autoFocus={!loan}
            value={personName} onChange={(e) => setPersonName(e.target.value)} />
          <datalist id="earlier-people">{people.map((p) => <option key={p.id} value={p.name} />)}</datalist>
        </div>
        <MoneyInput id="earlier-amount" label="Amount still owed" calc={amount} required />
        <div>
          <label htmlFor="earlier-due" className="label">Due date (optional)</label>
          <input id="earlier-due" type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>
        <div>
          <label htmlFor="earlier-notes" className="label">Note (optional)</label>
          <input id="earlier-notes" className="input" autoComplete="off" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  )
}

interface EarlierLoansProps {
  loans: LoanRecord[]
  onSettle: (loan: LoanRecord) => void
}

/** Loans from before tracking started: kept apart because they can be edited and deleted freely. */
export function EarlierLoans({ loans, onSettle }: EarlierLoansProps) {
  const remove = useDeleteEarlierLoan()
  const [editing, setEditing] = useState<LoanRecord | 'new' | null>(null)
  const [deleting, setDeleting] = useState<LoanRecord | null>(null)

  const confirmDelete = () => {
    if (!deleting) return
    remove.mutate(deleting.id, {
      onSuccess: () => toast.success('Loan deleted'),
      onError: (err) => toast.error(getApiError(err)),
      onSettled: () => setDeleting(null),
    })
  }

  return (
    <section className="card" aria-labelledby="earlier-loans-title">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
        <div>
          <h2 id="earlier-loans-title" className="text-base font-semibold text-foreground">Loans from before I started tracking</h2>
          <p className="text-sm text-muted-foreground">These don’t change your balances.</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setEditing('new')}>
          <Plus className="h-4 w-4" aria-hidden="true" /> Add earlier loan
        </button>
      </div>

      {loans.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">None added yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {loans.map((loan) => {
            // Once part of it is repaid, real transactions depend on it and the server refuses changes
            const untouched = loan.remaining_amount === loan.initial_amount
            return (
              <li key={loan.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate font-medium text-foreground">{loan.person_name}</p>
                  <p className="truncate text-sm text-muted-foreground">
                    {[loan.loan_type === 'lent' ? 'I lent' : 'I borrowed', loan.due_date && `due ${formatDate(loan.due_date)}`, loan.notes].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <p className={cn('text-lg font-semibold tabular-nums', loan.loan_type === 'lent' ? 'text-success' : 'text-warning')}>
                  {formatMoney(loan.remaining_amount)}
                </p>
                <div className="flex items-center gap-1">
                  <button type="button" className="btn-secondary" onClick={() => onSettle(loan)} aria-label={`Settle loan with ${loan.person_name}`}>
                    <Check className="h-4 w-4" aria-hidden="true" /> Settle
                  </button>
                  {untouched && (
                    <>
                      <button type="button" className={cn(ICON_BUTTON, 'hover:bg-muted hover:text-foreground')} aria-label={`Edit loan with ${loan.person_name}`} title="Edit" onClick={() => setEditing(loan)}>
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button type="button" className={cn(ICON_BUTTON, 'hover:bg-danger/10 hover:text-danger')} aria-label={`Delete loan with ${loan.person_name}`} title="Delete" onClick={() => setDeleting(loan)}>
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {editing && <EarlierLoanForm loan={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <DeleteDialog
          title="Delete this loan?"
          description={`${formatMoney(deleting.initial_amount)} ${deleting.loan_type === 'lent' ? 'lent to' : 'borrowed from'} ${deleting.person_name}. Your balances won’t change.`}
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
          isPending={remove.isPending}
        />
      )}
    </section>
  )
}
