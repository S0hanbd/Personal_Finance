/**
 * CRITICAL: Never use JavaScript native number for financial calculations.
 * All API money values arrive as strings. Process with Decimal only.
 */
import Decimal from 'decimal.js'

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP })

export type MoneyValue = string | Decimal

/**
 * The one ৳ formatter: Bangladeshi lakh grouping (3,63,870), no ".00" on
 * whole amounts, real minus sign for negatives (−৳1,200).
 * Accepts numbers only for chart axes/tooltips, which Recharts hands back as numbers.
 */
export function formatMoney(amount: MoneyValue | number): string {
  const d = new Decimal(amount)
  const [int, frac] = d.abs().toFixed(2).split('.')
  const grouped = int.length > 3
    ? `${int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${int.slice(-3)}`
    : int
  const sign = d.isNegative() && !d.isZero() ? '−' : ''
  return `${sign}৳${grouped}${frac === '00' ? '' : `.${frac}`}`
}

export function addMoney(a: MoneyValue, b: MoneyValue): Decimal {
  return new Decimal(a).plus(new Decimal(b))
}

export function subtractMoney(a: MoneyValue, b: MoneyValue): Decimal {
  return new Decimal(a).minus(new Decimal(b))
}

export function parseMoney(value: string): Decimal {
  try {
    const d = new Decimal(value)
    return d.isNaN() ? new Decimal(0) : d
  } catch { return new Decimal(0) }
}

export function sumMoney(amounts: MoneyValue[]): Decimal {
  return amounts.reduce<Decimal>((acc, val) => acc.plus(new Decimal(val)), new Decimal(0))
}
