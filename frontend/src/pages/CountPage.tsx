import { useState } from 'react'
import { toast } from 'sonner'
import { Plus, X } from 'lucide-react'
import {
  useActiveAccounts,
  useCreateCategory,
  useExpenseCategories,
  useReconcileAccount,
} from '@/hooks/useFinanceQueries'
import { useCountDraft } from '@/hooks/useCountDraft'
import { formatMoney, parseMoney, subtractMoney, sumMoney } from '@/lib/money'
import { getApiError } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { FinancialAccount } from '@/types'

function isMoney(value: string): boolean {
  return /^\d+(\.\d{1,2})?$/.test(value.trim())
}

function CountPanel({ account }: { account: FinancialAccount }) {
  const { draft, setDraft, clear } = useCountDraft(account.id)
  const { data: categories = [] } = useExpenseCategories()
  const createCategory = useCreateCategory()
  const reconcile = useReconcileAccount(account.id)
  const [newCategory, setNewCategory] = useState('')

  const recorded = account.current_balance
  const hasCounted = isMoney(draft.counted)
  const gap = hasCounted ? subtractMoney(recorded, draft.counted) : null
  const explained = sumMoney(draft.items.filter((i) => isMoney(i.amount)).map((i) => i.amount))
  const left = gap ? gap.minus(explained) : null
  const badItem = draft.items.some((i) => !isMoney(i.amount) || parseMoney(i.amount).lte(0))

  let problem: string | null = null
  if (gap?.isNegative()) problem = 'You have more than recorded. Add income or fix the balance instead.'
  else if (left?.isNegative()) problem = 'Your items add up to more than the gap. Lower or remove one.'
  else if (badItem) problem = 'Every item needs an amount above 0.'

  const canConfirm = hasCounted && !problem && !reconcile.isPending

  const addItem = (category: number) =>
    setDraft((d) => ({ ...d, items: [...d.items, { id: crypto.randomUUID(), category, amount: '' }] }))

  const addCategory = async () => {
    const name = newCategory.trim()
    if (!name) return
    try {
      const cat = await createCategory.mutateAsync(name)
      setNewCategory('')
      addItem(cat.id)
    } catch (err) {
      toast.error(getApiError(err))
    }
  }

  const confirm = async () => {
    try {
      const res = await reconcile.mutateAsync({
        counted: draft.counted.trim(),
        items: draft.items.map((i) => ({ category: i.category, amount: i.amount.trim() })),
      })
      toast.success(`Recorded ${res.created} expense${res.created === 1 ? '' : 's'}.`)
      clear()
    } catch (err) {
      toast.error(getApiError(err))
    }
  }

  const categoryName = (id: number) => categories.find((c) => c.id === id)?.name ?? 'Category'

  return (
    <section className="card space-y-5 p-4 sm:p-5" aria-label={`Count ${account.name}`}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="label">Recorded balance</p>
          <p className="text-2xl font-bold tabular-nums">{formatMoney(recorded)}</p>
        </div>
        <div>
          <label htmlFor="counted" className="label">Money I have right now</label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-2.5 font-semibold text-muted-foreground" aria-hidden="true">৳</span>
            <input
              id="counted"
              className="input h-11 pl-7 text-lg font-semibold"
              inputMode="decimal"
              autoComplete="off"
              value={draft.counted}
              onChange={(e) => setDraft((d) => ({ ...d, counted: e.target.value }))}
            />
          </div>
        </div>
      </div>

      {draft.counted && !hasCounted && (
        <p className="text-sm text-danger" role="alert">Enter a plain amount, like 850 or 850.50.</p>
      )}

      {gap && !gap.isNegative() && left && (
        <div className="rounded-lg border bg-muted/50 p-3 text-sm" aria-live="polite">
          <p>Gap to explain: <strong className="tabular-nums">{formatMoney(gap)}</strong></p>
          <p>
            Still unexplained: <strong className="tabular-nums">{formatMoney(left)}</strong>
            {left.gt(0) && <span className="text-muted-foreground"> — saved as “Unaccounted” on confirm</span>}
          </p>
        </div>
      )}
      {problem && <p className="text-sm text-danger" role="alert">{problem}</p>}

      <div>
        <p className="label">Where did it go? Tap to add</p>
        <div className="flex flex-wrap gap-2">
          {categories.filter((c) => c.status === 'active').map((c) => (
            <button key={c.id} type="button" className="btn-secondary min-h-[32px] px-3 text-sm" onClick={() => addItem(c.id)}>
              {c.name}
            </button>
          ))}
        </div>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => { e.preventDefault(); void addCategory() }}
        >
          <label htmlFor="new-category" className="sr-only">New category</label>
          <input id="new-category" className="input max-w-[220px]" placeholder="New category" value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)} />
          <button type="submit" className="btn-secondary" disabled={!newCategory.trim() || createCategory.isPending}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Add
          </button>
        </form>
      </div>

      {draft.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No items yet. Nothing is saved until you confirm.</p>
      ) : (
        <ul className="space-y-2">
          {draft.items.map((item) => (
            <li key={item.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{categoryName(item.category)}</span>
              <label htmlFor={`amt-${item.id}`} className="sr-only">Amount for {categoryName(item.category)}</label>
              <input
                id={`amt-${item.id}`}
                className={cn('input w-32 tabular-nums', item.amount && !isMoney(item.amount) && 'border-danger')}
                inputMode="decimal"
                autoComplete="off"
                autoFocus={!item.amount}
                placeholder="৳"
                value={item.amount}
                onChange={(e) => setDraft((d) => ({
                  ...d, items: d.items.map((i) => (i.id === item.id ? { ...i, amount: e.target.value } : i)),
                }))}
              />
              <button type="button" className="btn-secondary min-h-[32px] min-w-[32px] px-2" aria-label={`Remove ${categoryName(item.category)}`}
                onClick={() => setDraft((d) => ({ ...d, items: d.items.filter((i) => i.id !== item.id) }))}>
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
        <button type="button" className="btn-secondary" onClick={clear} disabled={!draft.counted && draft.items.length === 0}>
          Discard
        </button>
        <button type="button" className="btn-primary" disabled={!canConfirm} onClick={() => void confirm()}>
          {reconcile.isPending ? 'Saving…' : 'Confirm and record'}
        </button>
      </div>
    </section>
  )
}

export function CountPage() {
  const { data: accounts = [], isLoading, isError } = useActiveAccounts()
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const selected = accounts.find((a) => a.id === selectedId)

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Count money</h1>
        <p className="text-sm text-muted-foreground">
          Count what you have, then explain the gap. Nothing is recorded until you confirm; your draft is kept if you close the app.
        </p>
      </header>

      {isLoading && <p className="text-sm text-muted-foreground">Loading accounts…</p>}
      {isError && <p className="text-sm text-danger" role="alert">Could not load accounts. Refresh and try again.</p>}
      {!isLoading && !isError && accounts.length === 0 && (
        <p className="text-sm text-muted-foreground">Add an account first, then come back to count it.</p>
      )}

      <div className="flex flex-wrap gap-2" role="group" aria-label="Account to count">
        {accounts.map((a) => (
          <button key={a.id} type="button" aria-pressed={a.id === selectedId}
            className={cn('btn-secondary', a.id === selectedId && 'border-primary bg-primary/10 text-primary')}
            onClick={() => setSelectedId(a.id)}>
            {a.name}
          </button>
        ))}
      </div>

      {selected && <CountPanel key={selected.id} account={selected} />}
    </div>
  )
}
