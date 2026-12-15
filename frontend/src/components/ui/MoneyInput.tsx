import type { ReactNode, Ref } from 'react'
import type { useCalculatorInput } from '@/hooks/useCalculatorInput'
import { formatMoney } from '@/lib/money'
import { cn } from '@/lib/utils'

interface MoneyInputProps {
  id: string
  label: string
  /** The return value of useCalculatorInput() owned by the form. */
  calc: ReturnType<typeof useCalculatorInput>
  required?: boolean
  autoFocus?: boolean
  large?: boolean
  hint?: ReactNode
  inputRef?: Ref<HTMLInputElement>
}

/** ৳ amount field: accepts expressions like 200+150 and previews the total. */
export function MoneyInput({ id, label, calc, required, autoFocus, large, hint, inputRef }: MoneyInputProps) {
  const showPreview = calc.isExpression && calc.previewValue
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <div className="relative">
        <span className={cn('pointer-events-none absolute left-3 font-semibold text-muted-foreground', large ? 'top-2.5 text-base' : 'top-2 text-sm')} aria-hidden="true">৳</span>
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          required={required}
          autoFocus={autoFocus}
          value={calc.displayValue}
          onChange={calc.handleChange}
          onBlur={calc.handleBlur}
          onKeyDown={calc.handleKeyDown}
          aria-describedby={showPreview || hint ? `${id}-hint` : undefined}
          className={cn('input pl-7', large && 'h-11 text-lg font-semibold')}
        />
      </div>
      {(showPreview || hint) && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted-foreground" aria-live="polite">
          {showPreview ? <span className="font-medium text-primary">= {formatMoney(calc.previewValue ?? '0')}</span> : hint}
        </p>
      )}
    </div>
  )
}
