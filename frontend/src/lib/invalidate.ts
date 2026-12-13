import type { QueryClient } from '@tanstack/react-query'

/**
 * Every query whose data is derived from account balances or transactions.
 * Any mutation that moves money must refresh all of them, otherwise the
 * dashboard, budgets, analytics etc. show stale numbers.
 */
const MONEY_QUERY_KEYS = [
  'accounts',
  'transactions',
  'transfers',
  'analytics',
  'budget-performance',
  'monthly-budgets',
  'projects',
  'lending',
  'obligations',
  'bill-occurrences',
  'planned-purchases',
] as const

export function invalidateMoney(queryClient: QueryClient): Promise<void> {
  return Promise.all(
    MONEY_QUERY_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
  ).then(() => undefined)
}
