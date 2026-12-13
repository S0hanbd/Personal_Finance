import { useState } from 'react'
import {
  Wallet,
  Building2,
  Smartphone,
  CircleDollarSign,
  Plus,
  ArrowRightLeft,
  RefreshCw,
  AlertCircle,
} from 'lucide-react'
import { useAccounts, useCreateAccount } from '@/hooks/useFinanceQueries'
import { useCalculatorInput } from '@/hooks/useCalculatorInput'
import { Modal } from '@/components/ui/Modal'
import { MoneyInput } from '@/components/ui/MoneyInput'
import { useQuickAdd } from '@/store/quickAddStore'
import { formatMoney, sumMoney, parseMoney } from '@/lib/money'
import { getApiError } from '@/lib/api'
import type { FinancialAccount, AccountType } from '@/types'

// ── Icons & Colors per Account Type ──────────────────────────────────────────
const ACCOUNT_TYPE_CONFIG: Record<
  AccountType,
  { label: string; icon: React.ComponentType<{ className?: string }>; bg: string; text: string }
> = {
  cash: {
    label: 'Cash',
    icon: Wallet,
    bg: 'bg-success/10 border-success/20',
    text: 'text-success',
  },
  bank: {
    label: 'Bank',
    icon: Building2,
    bg: 'bg-primary/10 border-primary/20',
    text: 'text-primary',
  },
  mobile_banking: {
    label: 'Mobile banking (bKash, Nagad)',
    icon: Smartphone,
    bg: 'bg-primary/10 border-primary/20',
    text: 'text-primary',
  },
  other: {
    label: 'Other',
    icon: CircleDollarSign,
    bg: 'bg-muted border-border',
    text: 'text-foreground',
  },
}

// ── New account modal ────────────────────────────────────────────────────────
function NewAccountModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('')
  const [accountType, setAccountType] = useState<AccountType>('cash')
  const openingBalance = useCalculatorInput()
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)
  const createMutation = useCreateAccount()

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!name.trim()) return setError('Enter an account name.')
    const parsed = parseMoney(openingBalance.resolvedValue || '0')
    if (parsed.isNegative()) return setError('Opening balance cannot be negative.')

    createMutation.mutate(
      { name: name.trim(), account_type: accountType, opening_balance: parsed.toFixed(2), description: description.trim() },
      {
        onSuccess: onClose,
        onError: (err: unknown) => setError(getApiError(err, 'Could not create the account. Check your connection and try again.')),
      },
    )
  }

  return (
    <Modal title="New account" onClose={onClose}>
      {error && (
        <div role="alert" className="mb-4 flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="account-name" className="label">Account name</label>
          <input
            id="account-name"
            type="text"
            required
            autoComplete="off"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. BRAC Bank, bKash, Wallet"
            className="input"
          />
        </div>
        <div>
          <label htmlFor="account-type" className="label">Type</label>
          <select id="account-type" value={accountType} onChange={(e) => setAccountType(e.target.value as AccountType)} className="input">
            {(Object.keys(ACCOUNT_TYPE_CONFIG) as AccountType[]).map((t) => (
              <option key={t} value={t}>{ACCOUNT_TYPE_CONFIG[t].label}</option>
            ))}
          </select>
        </div>
        <MoneyInput id="account-opening-bal" label="Opening balance" calc={openingBalance} hint="What the account holds today. Leave empty for ৳0." />
        <div>
          <label htmlFor="account-desc" className="label">Description <span className="font-normal text-muted-foreground">(optional)</span></label>
          <input id="account-desc" type="text" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Salary account" className="input" />
        </div>
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} disabled={createMutation.isPending} className="btn-secondary">Cancel</button>
          <button type="submit" disabled={createMutation.isPending} className="btn-primary">
            {createMutation.isPending ? 'Creating…' : 'Create account'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ── Account Card Component ────────────────────────────────────────────────────
interface AccountCardProps {
  account: FinancialAccount
  onTransfer: (accountId: string) => void
}

function AccountCard({ account, onTransfer }: AccountCardProps) {
  const config = ACCOUNT_TYPE_CONFIG[account.account_type] ?? ACCOUNT_TYPE_CONFIG.other
  const Icon = config.icon

  return (
    <div className="flex flex-col justify-between rounded-xl border border-border bg-white p-5 transition hover:shadow-sm hover:border-border/80">
      <div>
        {/* Top Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className={`flex h-10 w-10 items-center justify-center rounded-xl border ${config.bg} ${config.text}`}>
              <Icon className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-foreground line-clamp-1">{account.name}</h3>
              <p className="text-[11px] text-muted-foreground">{config.label}</p>
            </div>
          </div>
          {account.status !== 'active' && (
            <span className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
              Archived
            </span>
          )}
        </div>

        {/* Balance Display */}
        <div className="mt-5">
          <p className="text-xs text-muted-foreground">Current balance</p>
          <p className="text-2xl font-bold tracking-tight text-foreground tabular-nums mt-0.5">
            {formatMoney(account.current_balance)}
          </p>
          <p className="text-[11px] text-muted-foreground mt-1">
            Opening: <span className="font-mono">{formatMoney(account.opening_balance)}</span>
          </p>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="mt-5 pt-3 border-t border-border flex items-center gap-2">
        <button
          type="button"
          onClick={() => onTransfer(account.id.toString())}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground hover:bg-muted transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <ArrowRightLeft className="h-3.5 w-3.5" />
          Transfer
        </button>

      </div>
    </div>
  )
}

// ── Main Accounts Page ────────────────────────────────────────────────────────
export function AccountsPage() {
  const [isNewAccountOpen, setIsNewAccountOpen] = useState(false)
  const openQuickAdd = useQuickAdd((s) => s.open)

  const { data: accounts = [], isLoading, isError, refetch } = useAccounts()

  const activeAccounts = accounts.filter((a) => a.status === 'active')
  const totalBalance = sumMoney(activeAccounts.map((a) => a.current_balance))

  const handleOpenTransfer = (accountId: string) => openQuickAdd({ tab: 'transfer', accountId })

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Accounts</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Cash, bank and mobile wallets
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsNewAccountOpen(true)}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary/90"
        >
          <Plus className="h-4 w-4" />
          <span>New account</span>
        </button>
      </div>

      {/* Total Balance Summary Banner */}
      {!isLoading && !isError && accounts.length > 0 && (
        <div className="rounded-xl border border-border bg-white p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm text-muted-foreground">
                Total balance
              </p>
              <p className="text-3xl font-extrabold tracking-tight text-foreground tabular-nums mt-1">
                {formatMoney(totalBalance)}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Across {activeAccounts.length} active account{activeAccounts.length !== 1 ? 's' : ''}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => openQuickAdd({ tab: 'transfer' })}
                className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted transition"
              >
                <ArrowRightLeft className="h-4 w-4" />
                Transfer between accounts
              </button>
            </div>
          </div>
        </div>
      )}

      {/* State Matrix */}
      {isError ? (
        <div
          role="alert"
          className="flex flex-col items-center justify-center rounded-xl border border-destructive/20 bg-destructive/5 p-10 text-center"
        >
          <AlertCircle className="h-8 w-8 text-destructive mb-2" />
          <h3 className="text-sm font-semibold text-foreground">Failed to load accounts</h3>
          <p className="text-xs text-muted-foreground mt-1 max-w-sm">
            Could not connect to the accounts service. Check your connection or try again.
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="mt-4 inline-flex items-center gap-2 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted transition"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      ) : isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="rounded-xl border border-border bg-white p-5 space-y-4 animate-pulse">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-muted" />
                <div className="space-y-1.5">
                  <div className="h-4 w-28 bg-muted rounded" />
                  <div className="h-3 w-20 bg-muted rounded" />
                </div>
              </div>
              <div className="space-y-1 pt-2">
                <div className="h-3 w-16 bg-muted rounded" />
                <div className="h-7 w-32 bg-muted rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : accounts.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-white p-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted text-muted-foreground mb-4">
            <Wallet className="h-6 w-6" />
          </div>
          <h3 className="text-base font-semibold text-foreground">No accounts yet</h3>
          <p className="text-xs text-muted-foreground mt-1 max-w-sm">
            Add your cash-in-hand, bank accounts, or mobile wallets (bKash/Nagad) to start managing your finances.
          </p>
          <button
            type="button"
            onClick={() => setIsNewAccountOpen(true)}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary/90 transition"
          >
            <Plus className="h-4 w-4" />
            Create first account
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {accounts.map((account) => (
            <AccountCard
              key={account.id}
              account={account}
              onTransfer={handleOpenTransfer}
            />
          ))}
        </div>
      )}

      {/* New Account Modal */}
      {isNewAccountOpen && <NewAccountModal onClose={() => setIsNewAccountOpen(false)} />}

    </div>
  )
}

export default AccountsPage
