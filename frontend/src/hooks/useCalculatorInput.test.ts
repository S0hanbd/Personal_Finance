import { describe, it, expect } from 'vitest'
import { evaluateExpression } from './useCalculatorInput'

describe('evaluateExpression', () => {
  it('returns plain numbers unchanged', () => {
    expect(evaluateExpression('150')).toBe('150')
    expect(evaluateExpression('12.5')).toBe('12.5')
  })

  it('uses exact decimal arithmetic (no float drift)', () => {
    expect(evaluateExpression('0.1+0.2')).toBe('0.30')
    expect(evaluateExpression('1.005*1000')).toBe('1005.00')
    expect(evaluateExpression('0.3-0.1')).toBe('0.20')
  })

  it('respects precedence, parentheses and unary minus', () => {
    expect(evaluateExpression('20+40-5*3')).toBe('45.00')
    expect(evaluateExpression('(20+40)*2')).toBe('120.00')
    expect(evaluateExpression('2(3+1)')).toBe('8.00')
    expect(evaluateExpression('-5+10')).toBe('5.00')
  })

  it('rounds division to 2 places half-up', () => {
    expect(evaluateExpression('10/3')).toBe('3.33')
    expect(evaluateExpression('2/3')).toBe('0.67')
  })

  it('rejects invalid input', () => {
    expect(evaluateExpression('')).toBeNull()
    expect(evaluateExpression('abc')).toBeNull()
    expect(evaluateExpression('5/0')).toBeNull()
    expect(evaluateExpression('1.2.3+1')).toBeNull()
    expect(evaluateExpression('5+')).toBeNull()
  })
})
