import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { AlertCircle, AlertTriangle, ArrowRightLeft, Plus, TrendingDown, TrendingUp } from 'lucide-react'
import Decimal from 'decimal.js'
import {
  useAccounts,
  useExpenseCategories,
  useIncomeSources,
  useCreateTransaction,
  useCreateTransfer,
  useCreateCategory,
  useCreateIncomeSource,
} from '@/hooks/useFinanceQueries'
import { useUpdateTransaction } from '@/hooks/useTransactions'
import { useProjects } from '@/hooks/useProjectsQueries'
import { useCalculatorInput } from '@/hooks/useCalculatorInput'
import { Modal } from '@/components/ui/Modal'
import { MoneyInput } from '@/components/ui/MoneyInput'
import { AccountSelect } from '@/components/ui/AccountSelect'
import { cn } from '@/lib/utils'
import { todayLocal } from '@/lib/date'
import { formatMoney, parseMoney } from '@/lib/money'
import { getApiError } from '@/lib/api'
import type { QuickAddTab } from '@/store/quickAddStore'
import type { Transaction } from '@/types'

export type TabType = QuickAddTab

interface QuickAddModalProps {
  onClose: () => void
  initialTab?: TabType
  initialAccountId?: string
  /** Edit an existing income/expense instead of creating one. */
  editing?: Transaction
}

const TABS: Record<TabType, { label: string; icon: typeof TrendingDown; active: string; submit: string }> = {
  expense: { label: 'Expense', icon: TrendingDown, active: 'text-danger', submit: 'Add expense' },
  income: { label: 'Income', icon: TrendingUp, active: 'text-success', submit: 'Add income' },
  transfer: { label: 'Transfer', icon: ArrowRightLeft, active: 'text-primary', submit: 'Record transfer' },
}

// ── Remembered choices (last account + category per type, category usage) ──
const MEMORY_KEY = 'pf.quickAdd'
interface Memory {
  last: Partial<Record<TabType, { account?: string; pick?: string }>>
  counts: Record<string, number>
}

function readMemory(): Memory {
  try {
    const parsed: Partial<Memory> = JSON.parse(localStorage.getItem(MEMORY_KEY) ?? '{}')
    return { last: parsed.last ?? {}, counts: parsed.counts ?? {} }
  } catch {
    return { last: {}, counts: {} }
  }
}

function remember(tab: TabType, account: string, pick: string) {
  const memory = readMemory()
  memory.last[tab] = { account, pick }
  if (pick) memory.counts[`${tab}:${pick}`] = (memory.counts[`${tab}:${pick}`] ?? 0) + 1
  localStorage.setItem(MEMORY_KEY, JSON.stringify(memory))
}

/**
 * Mount conditionally (`{open && <QuickAddModal/>}`): every open starts with
 * fresh state, so there is no reset effect and no hook-order hazard.
 */
export function QuickAddModal({ onClose, initialTab = 'expense', initialAccountId, editing }: QuickAddModalProps) {
  const isEditing = Boolean(editing)
  const [memory] = useState(readMemory)
  const [tab, setTab] = useState<TabType>(
    editing?.transaction_type === 'income' ? 'income' : editing ? 'expense' : initialTab,
  )
  const amount = useCalculatorInput({ initialValue: editing ? new Decimal(editing.amount).toString() : '' })
  const [accountId, setAccountId] = useState(editing ? String(editing.account) : initialAccountId ?? '')
  const [destinationId, setDestinationId] = useState('')
  // null = not touched yet → fall back to the remembered choice for this tab
  const [pickId, setPickId] = useState<string | null>(
    editing ? String(editing.category ?? editing.income_source ?? '') : null,
  )
  const [newName, setNewName] = useState<string | null>(null)
  const [showProject, setShowProject] = useState(Boolean(editing?.project_item))
  const [projectItemId, setProjectItemId] = useState(editing?.project_item ? String(editing.project_item) : '')
  const [description, setDescription] = useState(editing?.description ?? '')
  const [transactionDate, setTransactionDate] = useState(editing?.transaction_date ?? todayLocal())
  const [error, setError] = useState<string | null>(null)

  const { data: allAccounts = [], isLoading: accountsLoading } = useAccounts()
  const accounts = useMemo(() => allAccounts.filter((a) => a.status === 'active'), [allAccounts])
  const { data: categories = [] } = useExpenseCategories()
  const { data: sources = [] } = useIncomeSources()
  const { data: projects = [] } = useProjects()

  const createTx = useCreateTransaction()
  const createTransfer = useCreateTransfer()
  const updateTx = useUpdateTransaction()
  const createCategory = useCreateCategory()
  const createSource = useCreateIncomeSource()
  const isPending = createTx.isPending || createTransfer.isPending || updateTx.isPending
  const isCreatingName = createCategory.isPending || createSource.isPending

  const isActive = (id: string | undefined) => Boolean(id) && accounts.some((a) => String(a.id) === id)
  const remembered = memory.last[tab]
  const account = isActive(accountId)
    ? accountId
    : isActive(remembered?.account) ? remembered?.account ?? '' : String(accounts[0]?.id ?? '')
  const destination = isActive(destinationId) && destinationId !== account
    ? destinationId
    : String(accounts.find((a) => String(a.id) !== account)?.id ?? '')

  const options = (tab === 'income' ? sources : categories).filter((o) => o.status !== 'archived')
  const pick = pickId ?? (options.some((o) => String(o.id) === remembered?.pick) ? remembered?.pick ?? '' : '')
  const chips = useMemo(
    () => [...options]
      .sort((a, b) => (memory.counts[`${tab}:${b.id}`] ?? 0) - (memory.counts[`${tab}:${a.id}`] ?? 0))
      .slice(0, 6),
    [options, memory, tab],
  )

  const projectItems = projects
    .filter((p) => p.status === 'active')
    .flatMap((p) => (p.items ?? []).map((item) => ({ id: item.id, label: `${p.name} — ${item.name}` })))

  // Soft warning: would this payment take the account below zero?
  const amountValue = parseMoney(amount.resolvedValue)
  const selected = accounts.find((a) => String(a.id) === account)
  let balanceAfter: Decimal | null = null
  if (selected && tab !== 'income' && amountValue.gt(0)) {
    const refund = editing && String(editing.account) === account ? new Decimal(editing.amount) : new Decimal(0)
    balanceAfter = new Decimal(selected.current_balance).plus(refund).minus(amountValue)
  }

  const switchTab = (next: TabType) => {
    setTab(next)
    setPickId(null)
    setNewName(null)
    setError(null)
  }

  const handleCreateName = async () => {
    const name = newName?.trim()
    if (!name) return
    try {
      const created = tab === 'income' ? await createSource.mutateAsync(name) : await createCategory.mutateAsync(name)
      setPickId(String(created.id))
      setNewName(null)
    } catch (err: unknown) {
      setError(getApiError(err, `Could not create that ${tab === 'income' ? 'source' : 'category'}. Try a different name.`))
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isPending) return
    setError(null)
    if (amountValue.lte(0)) return setError('Enter an amount greater than zero.')
    if (!account) return setError('Choose an account.')
    if (tab === 'transfer' && !destination) return setError('Choose a different destination account.')

    const amountStr = amountValue.toFixed(2)
    const pickNum = pick ? Number(pick) : null
    try {
      if (editing) {
        await updateTx.mutateAsync({
          id: editing.id,
          account: Number(account),
          amount: amountStr,
          category: tab === 'expense' ? pickNum : null,
          income_source: tab === 'income' ? pickNum : null,
          project_item: tab === 'expense' && showProject && projectItemId ? Number(projectItemId) : null,
          description: description.trim(),
          transaction_date: transactionDate,
        })
        toast.success('Transaction updated')
      } else if (tab === 'transfer') {
        await createTransfer.mutateAsync({
          source_account: Number(account),
          destination_account: Number(destination),
          amount: amountStr,
          description: description.trim(),
          transaction_date: transactionDate,
        })
        toast.success(`Transferred ${formatMoney(amountStr)}`)
      } else {
        await createTx.mutateAsync({
          account: Number(account),
          transaction_type: tab,
          amount: amountStr,
          category: tab === 'expense' ? pickNum : null,
          income_source: tab === 'income' ? pickNum : null,
          ...(tab === 'expense' && showProject && projectItemId ? { project_item: Number(projectItemId) } : {}),
          description: description.trim(),
          transaction_date: transactionDate,
        })
        remember(tab, account, pick)
        toast.success(`${TABS[tab].label} of ${formatMoney(amountStr)} saved`)
      }
      onClose()
    } catch (err: unknown) {
      setError(getApiError(err, 'Could not save. Check the fields and try again.'))
    }
  }

  return (
    <Modal title={isEditing ? `Edit ${tab}` : 'Record transaction'} onClose={onClose} size="lg">
      {!isEditing && (
        <div className="mb-4 flex rounded-lg bg-muted p-1" role="radiogroup" aria-label="Transaction type">
          {(Object.keys(TABS) as TabType[]).map((t) => {
            const { label, icon: Icon, active } = TABS[t]
            return (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={tab === t}
                onClick={() => switchTab(t)}
                className={cn(
                  'flex flex-1 items-center justify-center gap-1.5 rounded-md py-2 text-sm font-semibold transition-colors',
                  tab === t ? 'bg-white text-foreground shadow-sm' : 'text-muted-foreground hover:bg-white/60',
                )}
              >
                <Icon size={14} aria-hidden="true" className={cn(tab === t && active)} />
                {label}
              </button>
            )
          })}
        </div>
      )}

      {error && (
        <div role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {accounts.length === 0 && !accountsLoading ? (
        <div className="rounded-lg border border-warning/30 bg-warning/10 p-4 text-sm text-foreground">
          <p className="font-semibold">No accounts yet</p>
          <p className="mt-1 text-muted-foreground">Add an account (cash, bank or bKash) before recording transactions.</p>
          <Link to="/accounts" onClick={onClose} className="btn-primary mt-3">Go to accounts</Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <MoneyInput id="tx-amount" label="Amount" calc={amount} required autoFocus large />

          {tab !== 'transfer' && (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="tx-pick" className="text-sm font-medium text-foreground">
                  {tab === 'expense' ? 'Category' : 'Income source'} <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                {newName === null && (
                  <button type="button" onClick={() => setNewName('')} className="inline-flex items-center gap-0.5 text-xs font-medium text-primary hover:underline">
                    <Plus size={12} aria-hidden="true" /> New
                  </button>
                )}
              </div>
              {newName !== null ? (
                <div className="flex gap-2">
                  <input
                    id="tx-pick"
                    autoFocus
                    value={newName}
                    placeholder={tab === 'expense' ? 'New category name' : 'New source name'}
                    onChange={(e) => setNewName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        handleCreateName()
                      }
                    }}
                    className="input flex-1"
                  />
                  <button type="button" onClick={handleCreateName} disabled={isCreatingName} className="btn-secondary">Add</button>
                  <button type="button" onClick={() => setNewName(null)} className="btn-secondary">Cancel</button>
                </div>
              ) : (
                <>
                  {chips.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label={tab === 'expense' ? 'Frequent categories' : 'Frequent sources'}>
                      {chips.map((o) => {
                        const on = pick === String(o.id)
                        return (
                          <button
                            key={o.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => setPickId(on ? '' : String(o.id))}
                            className={cn(
                              'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                              on ? 'border-primary bg-primary text-white' : 'border-border bg-white text-foreground hover:bg-muted',
                            )}
                          >
                            {o.name}
                          </button>
                        )
                      })}
                    </div>
                  )}
                  <select id="tx-pick" value={pick} onChange={(e) => setPickId(e.target.value)} className="input">
                    <option value="">{tab === 'expense' ? 'No category' : 'No source'}</option>
                    {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                </>
              )}
            </div>
          )}

          {tab === 'transfer' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <AccountSelect id="tx-from" label="From account" activeOnly required value={account} onChange={setAccountId} />
              <AccountSelect id="tx-to" label="To account" activeOnly required value={destination} onChange={setDestinationId} disabledId={account} />
            </div>
          ) : (
            <AccountSelect
              id="tx-account"
              label={tab === 'expense' ? 'Paid from' : 'Received into'}
              activeOnly
              required
              value={account}
              onChange={setAccountId}
            />
          )}
          {balanceAfter?.isNegative() && selected && balanceAfter.lt(selected.current_balance) && (
            <p role="status" className="-mt-2 flex items-center gap-1.5 text-xs text-foreground">
              <AlertTriangle size={14} aria-hidden="true" className="shrink-0 text-warning" />
              This leaves {selected?.name} at {formatMoney(balanceAfter)}. You can still save it.
            </p>
          )}

          {tab === 'expense' && (projectItems.length > 0 || showProject) && (
            showProject ? (
              <div>
                <label htmlFor="tx-project-item" className="label">Project item</label>
                <select id="tx-project-item" value={projectItemId} onChange={(e) => setProjectItemId(e.target.value)} className="input">
                  <option value="">No project</option>
                  {projectItems.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>
              </div>
            ) : (
              <button type="button" onClick={() => setShowProject(true)} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                <Plus size={14} aria-hidden="true" /> Add to project
              </button>
            )
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="tx-date" className="label">Date</label>
              <input id="tx-date" type="date" value={transactionDate} onChange={(e) => setTransactionDate(e.target.value)} className="input" />
            </div>
            <div>
              <label htmlFor="tx-desc" className="label">Note <span className="font-normal text-muted-foreground">(optional)</span></label>
              <input id="tx-desc" type="text" autoComplete="off" placeholder="What was this for?" value={description} onChange={(e) => setDescription(e.target.value)} className="input" />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <button type="button" onClick={onClose} disabled={isPending} className="btn-secondary">Cancel</button>
            <button
              type="submit"
              disabled={isPending}
              className="btn-primary"
            >
              {isPending ? 'Saving…' : isEditing ? 'Save changes' : TABS[tab].submit}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
