import { describe, it, expect } from 'vitest'
import { toLocalISODate, monthRange, daysUntil, todayLocal, parseLocalDate } from './date'

describe('date helpers', () => {
  it('toLocalISODate uses local calendar fields, zero-padded', () => {
    expect(toLocalISODate(new Date(2026, 0, 5, 0, 30))).toBe('2026-01-05')
    expect(toLocalISODate(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31')
  })

  it('todayLocal matches local date', () => {
    expect(todayLocal()).toBe(toLocalISODate(new Date()))
  })

  it('monthRange handles month lengths and leap years', () => {
    expect(monthRange(2026, 2)).toEqual({ start: '2026-02-01', end: '2026-02-28' })
    expect(monthRange(2028, 2)).toEqual({ start: '2028-02-01', end: '2028-02-29' })
    expect(monthRange(2026, 12)).toEqual({ start: '2026-12-01', end: '2026-12-31' })
  })

  it('parseLocalDate returns local midnight', () => {
    const d = parseLocalDate('2026-03-09')
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 2, 9, 0])
  })

  it('daysUntil counts whole calendar days regardless of time of day', () => {
    const lateEvening = new Date(2026, 4, 10, 23, 30)
    expect(daysUntil('2026-05-10', lateEvening)).toBe(0)
    expect(daysUntil('2026-05-11', lateEvening)).toBe(1)
    expect(daysUntil('2026-05-01', lateEvening)).toBe(-9)
    expect(daysUntil('2027-05-10', lateEvening)).toBe(365)
  })
})
