/**
 * Local-calendar date helpers. Never use `toISOString()` for a calendar date:
 * it converts to UTC and returns yesterday's date for users east of UTC
 * (e.g. Asia/Dhaka before 06:00).
 */

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** Format a Date as YYYY-MM-DD in the local timezone. */
export function toLocalISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Today's date as YYYY-MM-DD in the local timezone. */
export function todayLocal(): string {
  return toLocalISODate(new Date())
}

/** First and last day of a month (month is 1-12) as YYYY-MM-DD. */
export function monthRange(year: number, month: number): { start: string; end: string } {
  return {
    start: toLocalISODate(new Date(year, month - 1, 1)),
    end: toLocalISODate(new Date(year, month, 0)),
  }
}

/** Parse YYYY-MM-DD as a local-midnight Date (not UTC). */
export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

/**
 * Whole calendar days from today until dateStr (YYYY-MM-DD).
 * 0 = today, negative = past. Uses UTC of the local calendar dates so DST
 * shifts never produce fractional days.
 */
export function daysUntil(dateStr: string, today: Date = new Date()): number {
  const target = parseLocalDate(dateStr)
  const a = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  const b = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate())
  return Math.round((b - a) / 86_400_000)
}

/** Display a YYYY-MM-DD (or ISO datetime) string as dd/mm/yyyy. */
export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—'
  const [y, m, d] = dateStr.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}
