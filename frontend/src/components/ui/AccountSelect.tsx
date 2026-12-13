import type { ReactNode } from 'react'
import { useAccounts } from '@/hooks/useFinanceQueries'
import { formatMoney } from '@/lib/money'

interface AccountSelectProps {
  id: string
  label: ReactNode
  value: string
  onChange: (id: string) => void
  /** Hide closed/archived accounts (they cannot take new transactions). */
  activeOnly?: boolean
  /** Text of a leading empty option; omit to force a choice. */
  emptyLabel?: string
  /** An account id that cannot be picked (e.g. the other side of a transfer). */
  disabledId?: string
  required?: boolean
}

export function AccountSelect({ id, label, value, onChange, activeOnly, emptyLabel, disabledId, required }: AccountSelectProps) {
  const { data = [] } = useAccounts()
  const accounts = activeOnly ? data.filter((a) => a.status === 'active') : data
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <select id={id} value={value} required={required} onChange={(e) => onChange(e.target.value)} className="input">
        {emptyLabel !== undefined && <option value="">{emptyLabel}</option>}
        {accounts.map((a) => (
          <option key={a.id} value={a.id} disabled={String(a.id) === disabledId}>
            {a.name} — {formatMoney(a.current_balance)}
          </option>
        ))}
      </select>
    </div>
  )
}
