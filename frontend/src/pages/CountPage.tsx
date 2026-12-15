import { useState } from 'react'
import { toast } from 'sonner'
import { CircleHelp, Plus, Search, X } from 'lucide-react'
import {
  useActiveAccounts,
  useCreateCategory,
  useExpenseCategories,
  useReconcileAccount,
} from '@/hooks/useFinanceQueries'
import { evaluateExpression } from '@/hooks/useCalculatorInput'
import { useCountDraft, type CountItem } from '@/hooks/useCountDraft'
import { Modal } from '@/components/ui/Modal'
import { formatMoney, parseMoney, subtractMoney, sumMoney } from '@/lib/money'
import { getApiError } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { ExpenseCategory, FinancialAccount } from '@/types'

/** The category the server files the leftover under. */
const UNACCOUNTED = 'Unaccounted'

const HELP = [
  ['What is this for?', 'Finding out where your money went when you forgot to write it down.'],
  ['How do I use it?', 'Pick an account and enter the money you have now. Then tap what you spent on, or type to search or add a category, and enter each amount, with a comment if you like. Sums like 200+150 work too.'],
  ['What if I can’t remember everything?', 'That’s fine. Whatever is left is recorded as “Unaccounted”.'],
  ['When is it saved?', 'Only when you press Record. Each item then becomes a normal expense dated today, which you can edit in Transactions.'],
  ['Can I close the app halfway?', 'Yes. Your draft stays on this device, separately for each account.'],
  ['What if I have more than recorded?', 'You can’t record that here. Check your count, or add the missing income first.'],
] as const

/** Typed amount (plain or a sum like 200+150) as a money string, or null if it isn't one. */
function toAmount(value: string): string | null {
  const result = evaluateExpression(value.replace(/,/g, ''))
  return result !== null && /^\d+(\.\d{1,2})?$/.test(result) ? result : null
}

interface AmountInputProps {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  large?: boolean
  autoFocus?: boolean
}

function AmountInput({ id, label, value, onChange, large, autoFocus }: AmountInputProps) {
  return (
    <div className={cn('relative', large ? 'w-full' : 'w-32 shrink-0 sm:w-40')}>
      <span
        className={cn('pointer-events-none absolute inset-y-0 left-3 flex items-center font-semibold text-muted-foreground', large ? 'text-2xl' : 'text-base')}
        aria-hidden="true"
      >
        ৳
      </span>
      <input
        id={id}
        aria-label={label}
        aria-invalid={value !== '' && toAmount(value) === null}
        className={cn('input font-semibold tabular-nums aria-[invalid=true]:border-danger', large ? 'h-16 pl-10 text-3xl' : 'h-11 pl-8 text-base')}
        inputMode="decimal"
        autoComplete="off"
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => onChange(toAmount(value) ?? value)}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
      />
    </div>
  )
}

function CountPanel({ account }: { account: FinancialAccount }) {
  const { draft, setDraft, clear, restore } = useCountDraft(account.id)
  const { data: categories = [] } = useExpenseCategories()
  const createCategory = useCreateCategory()
  const reconcile = useReconcileAccount(account.id)
  const [query, setQuery] = useState('')

  const categoryName = (id: number) => categories.find((c) => c.id === id)?.name ?? 'Category'

  const counted = toAmount(draft.counted)
  const gap = counted === null ? null : subtractMoney(account.current_balance, counted)
  const left = gap?.minus(sumMoney(draft.items.map((i) => toAmount(i.amount) ?? '0')))
  const incomplete = draft.items.find((i) => parseMoney(toAmount(i.amount) ?? '0').lte(0))

  let figureLabel = 'Left to explain'
  let problem: string | null = null
  if (draft.counted && counted === null) {
    problem = 'Enter an amount, like 850 or 500+350.'
  } else if (gap?.lt(0)) {
    figureLabel = 'More than recorded'
    problem = 'Check your count, or add the missing income first.'
  } else if (left?.lt(0)) {
    figureLabel = 'Over by'
    problem = 'Your items add up to more than the gap. Lower or remove one.'
  }

  const canRecord = gap?.gt(0) && !problem && !incomplete && !reconcile.isPending
  const figure = gap?.lt(0) ? gap : left

  const editItem = (id: string, change: Partial<CountItem>) =>
    setDraft((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, ...change } : i)) }))

  const name = query.trim()
  const choices = categories.filter((c) => c.status === 'active' && c.name !== UNACCOUNTED)
  const startsWithName = (c: ExpenseCategory) => c.name.toLowerCase().startsWith(name.toLowerCase())
  // Names that start with the typed text come first, so Enter picks the likeliest one
  const matches = choices.filter((c) => c.name.toLowerCase().includes(name.toLowerCase()))
    .sort((x, y) => Number(startsWithName(y)) - Number(startsWithName(x)))
  const exactMatch = matches.find((c) => c.name.toLowerCase() === name.toLowerCase())

  const addItem = (category: number) => {
    setDraft((d) => ({ ...d, items: [...d.items, { id: crypto.randomUUID(), category, amount: '' }] }))
    setQuery('')
  }

  const addCategory = async () => {
    if (!name || createCategory.isPending) return
    try {
      const created = await createCategory.mutateAsync(name)
      addItem(created.id)
    } catch (err) {
      toast.error(getApiError(err))
    }
  }

  /** Enter picks the exact match, else the first one shown, else adds a new category. */
  const submitQuery = () => {
    if (!name) return
    const pick = exactMatch ?? matches[0]
    if (pick) addItem(pick.id)
    else void addCategory()
  }

  const discard = () => {
    const previous = draft
    clear()
    toast('Draft discarded', { action: { label: 'Undo', onClick: () => restore(previous) } })
  }

  const record = async () => {
    if (counted === null) return
    try {
      const res = await reconcile.mutateAsync({
        counted,
        items: draft.items.map((i) => ({ category: i.category, amount: toAmount(i.amount) ?? '', note: i.note?.trim() ?? '' })),
      })
      toast.success(`Recorded ${res.created} expense${res.created === 1 ? '' : 's'}.`)
      clear()
    } catch (err) {
      toast.error(getApiError(err))
    }
  }

  return (
    <section className="card" aria-label={`Count ${account.name}`}>
      <div className="grid gap-5 p-5 sm:grid-cols-2 sm:gap-8 sm:p-6">
        <div>
          <p className="mb-2 text-base font-medium">I have now</p>
          <AmountInput
            id="counted"
            label="Money I have now"
            large
            value={draft.counted}
            onChange={(value) => setDraft((d) => ({ ...d, counted: value }))}
          />
        </div>
        <div aria-live="polite">
          <p className="mb-2 text-base font-medium">{figureLabel}</p>
          <p className={cn(
            'flex min-h-16 items-center text-4xl font-bold tabular-nums',
            !figure && 'text-muted-foreground',
            figure?.lt(0) && 'text-danger',
            figure?.isZero() && 'text-success',
          )}>
            {figure ? formatMoney(figure.abs()) : '—'}
          </p>
        </div>
        {problem && <p className="text-base text-danger sm:col-span-2" role="alert">{problem}</p>}
      </div>

      {(gap?.gt(0) || draft.items.length > 0) && (
        <div className="space-y-5 border-t border-border p-5 sm:p-6">
          <div>
            <h2 className="mb-3 text-base font-medium">Where did it go?</h2>
            <form className="relative mb-3" role="search" onSubmit={(e) => { e.preventDefault(); submitQuery() }}>
              <Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-muted-foreground" aria-hidden="true" />
              <input
                aria-label="Search or add a category"
                placeholder="Search or add a category"
                autoComplete="off"
                maxLength={100}
                className="input h-11 pl-10 text-base"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape') setQuery('') }}
              />
            </form>
            <div className="flex flex-wrap gap-2">
              {matches.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => addItem(c.id)}
                  className="min-h-11 max-w-full truncate rounded-full bg-primary/10 px-5 text-base font-medium text-primary transition-colors hover:bg-primary/20"
                >
                  {c.name}
                </button>
              ))}
              {name && !exactMatch && (
                <button
                  type="button"
                  onClick={() => void addCategory()}
                  disabled={createCategory.isPending}
                  className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border border-dashed border-secondary px-5 text-base font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                >
                  <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">Add “{name}”</span>
                </button>
              )}
            </div>
          </div>

          <ul className="divide-y divide-border">
            {draft.items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-2 py-2 sm:flex-nowrap">
                <span className="min-w-0 flex-1 truncate text-base font-medium sm:w-36 sm:flex-none">{categoryName(item.category)}</span>
                <input
                  aria-label={`Comment for ${categoryName(item.category)}`}
                  placeholder="Add a comment"
                  autoComplete="off"
                  className="input order-last h-11 basis-full text-base sm:order-none sm:min-w-0 sm:flex-1 sm:basis-0"
                  value={item.note ?? ''}
                  onChange={(e) => editItem(item.id, { note: e.target.value })}
                />
                <AmountInput
                  id={`amt-${item.id}`}
                  label={`Amount for ${categoryName(item.category)}`}
                  autoFocus={!item.amount}
                  value={item.amount}
                  onChange={(value) => editItem(item.id, { amount: value })}
                />
                <button
                  type="button"
                  aria-label={`Remove ${categoryName(item.category)}`}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-danger/10 hover:text-danger"
                  onClick={() => setDraft((d) => ({ ...d, items: d.items.filter((i) => i.id !== item.id) }))}
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </li>
            ))}
            {gap?.gt(0) && left?.gt(0) && (
              <li className="flex min-h-[60px] items-center justify-between gap-2 py-2 pr-[52px] text-base text-muted-foreground">
                <span>{UNACCOUNTED}</span>
                <span className="w-32 pl-3 font-semibold tabular-nums sm:w-40">{formatMoney(left)}</span>
              </li>
            )}
          </ul>
        </div>
      )}

      {(draft.counted || draft.items.length > 0) && (
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border p-5 sm:px-6">
          {!problem && gap?.isZero() && <p className="mr-auto text-base">It matches. Nothing to record.</p>}
          {!problem && gap?.gt(0) && incomplete && (
            <p className="mr-auto text-base text-muted-foreground">Enter an amount for {categoryName(incomplete.category)}</p>
          )}
          <button type="button" className="min-h-11 rounded-lg px-4 text-base font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50" onClick={discard} disabled={reconcile.isPending}>
            Discard
          </button>
          {!gap?.isZero() && (
            <button type="button" className="btn-primary h-11 px-6 text-base" disabled={!canRecord} onClick={() => void record()}>
              {reconcile.isPending ? 'Recording…' : gap?.gt(0) ? `Record ${formatMoney(gap)}` : 'Record'}
            </button>
          )}
        </div>
      )}
    </section>
  )
}

export function CountPage() {
  const { data: accounts = [], isLoading, isError, refetch } = useActiveAccounts()
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const selected = accounts.find((a) => a.id === selectedId) ?? accounts[0]

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center gap-1">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Count money</h1>
        <button
          type="button"
          aria-label="How counting works"
          title="How it works"
          onClick={() => setHelpOpen(true)}
          className="inline-flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <CircleHelp className="h-6 w-6" aria-hidden="true" />
        </button>
      </div>

      {isLoading && (
        <div className="animate-pulse space-y-5" role="status" aria-label="Loading accounts">
          <div className="h-[72px] w-64 rounded-xl bg-muted" />
          <div className="h-40 rounded-xl bg-muted" />
        </div>
      )}
      {isError && (
        <div className="card flex flex-wrap items-center justify-between gap-3 p-5" role="alert">
          <p className="text-base">Couldn’t load your accounts. Check your connection.</p>
          <button type="button" className="btn-secondary" onClick={() => void refetch()}>Try again</button>
        </div>
      )}
      {!isLoading && !isError && !selected && (
        <p className="card p-5 text-base">Add an account first, then come back to count it.</p>
      )}

      {selected && (
        <>
          <div className="flex flex-wrap gap-3" role="group" aria-label="Account to count">
            {accounts.map((a) => (
              <button
                key={a.id}
                type="button"
                aria-pressed={a.id === selected.id}
                onClick={() => setSelectedId(a.id)}
                className={cn(
                  'min-w-32 max-w-full rounded-xl border px-4 py-3 text-left transition-colors',
                  a.id === selected.id ? 'border-primary bg-primary text-white' : 'border-border bg-white hover:bg-muted',
                )}
              >
                <span className="block truncate text-sm">{a.name}</span>
                <span className="block text-lg font-bold tabular-nums">{formatMoney(a.current_balance)}</span>
              </button>
            ))}
          </div>
          <CountPanel key={selected.id} account={selected} />
        </>
      )}

      {helpOpen && (
        <Modal title="How counting works" size="lg" onClose={() => setHelpOpen(false)}>
          <dl className="space-y-4">
            {HELP.map(([question, answer]) => (
              <div key={question}>
                <dt className="text-base font-semibold">{question}</dt>
                <dd className="mt-0.5 text-base text-muted-foreground">{answer}</dd>
              </div>
            ))}
          </dl>
        </Modal>
      )}
    </div>
  )
}
