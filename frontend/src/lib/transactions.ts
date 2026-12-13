import type { TransactionType } from '@/types'

export const TYPE_LABELS: Record<TransactionType, string> = {
  income: 'Income',
  expense: 'Expense',
  lending: 'Lent',
  borrowing: 'Borrowed',
  loan_repayment: 'Repayment',
  loan_collection: 'Collected',
}

const CREDIT: TransactionType[] = ['income', 'borrowing', 'loan_collection']

/** Signed prefix shown before an amount: + money in, − money out. */
export function amountSign(type: TransactionType): string {
  if (CREDIT.includes(type)) return '+'
  return '−'
}

export function amountColor(type: TransactionType): string {
  if (CREDIT.includes(type)) return 'text-success'
  return 'text-danger'
}

/** Only plain income/expense rows can be edited; transfers and loans cannot. */
export function isEditable(type: TransactionType): boolean {
  return type === 'income' || type === 'expense'
}
