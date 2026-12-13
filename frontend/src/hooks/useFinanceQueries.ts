import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '@/lib/api'
import { invalidateMoney } from '@/lib/invalidate'
import type { FinancialAccount, IncomeSource, ExpenseCategory, Transaction } from '@/types'

// Helper to extract list from paginated or non-paginated responses
function extractResults<T>(data: { results?: T[] } | T[]): T[] {
  if (Array.isArray(data)) return data
  if (data && Array.isArray(data.results)) return data.results
  return []
}

export function useAccounts() {
  return useQuery<FinancialAccount[]>({
    queryKey: ['accounts'],
    queryFn: async () => {
      const res = await api.get('/accounts/')
      return extractResults<FinancialAccount>(res.data)
    },
  })
}

/** Accounts that can be used for new money movements (closed/archived excluded). */
export function useActiveAccounts() {
  return useQuery<FinancialAccount[], Error, FinancialAccount[]>({
    queryKey: ['accounts'],
    queryFn: async () => {
      const res = await api.get('/accounts/')
      return extractResults<FinancialAccount>(res.data)
    },
    select: (accounts) => accounts.filter((a) => a.status === 'active'),
  })
}

export function useIncomeSources() {
  return useQuery<IncomeSource[]>({
    queryKey: ['income-sources'],
    queryFn: async () => {
      const res = await api.get('/transactions/income-sources/')
      return extractResults<IncomeSource>(res.data)
    },
  })
}

export function useExpenseCategories() {
  return useQuery<ExpenseCategory[]>({
    queryKey: ['expense-categories'],
    queryFn: async () => {
      const res = await api.get('/transactions/categories/')
      return extractResults<ExpenseCategory>(res.data)
    },
  })
}

export interface CreateTransactionPayload {
  account: number
  transaction_type: 'income' | 'expense'
  amount: string
  category?: number | null
  income_source?: number | null
  project_item?: number | null
  description?: string
  transaction_date: string
}

export function useCreateTransaction() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (payload: CreateTransactionPayload): Promise<Transaction> => {
      const res = await api.post('/transactions/', payload)
      return res.data
    },
    onSuccess: () => invalidateMoney(queryClient),
  })
}

export interface CreateTransferPayload {
  source_account: number
  destination_account: number
  amount: string
  description?: string
  transaction_date: string
}

export function useCreateTransfer() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (payload: CreateTransferPayload) => {
      const res = await api.post('/transactions/transfers/', payload)
      return res.data
    },
    onSuccess: () => invalidateMoney(queryClient),
  })
}

export function useCreateCategory() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (name: string): Promise<ExpenseCategory> => {
      const res = await api.post('/transactions/categories/', { name })
      return res.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expense-categories'] })
    },
  })
}

export function useCreateIncomeSource() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (name: string): Promise<IncomeSource> => {
      const res = await api.post('/transactions/income-sources/', { name })
      return res.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['income-sources'] })
    },
  })
}

export function useCreateAccount() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (payload: { name: string; account_type: string; opening_balance: string; description?: string }): Promise<FinancialAccount> => {
      const res = await api.post('/accounts/', payload)
      return res.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['accounts'] })
    },
  })
}

export function useReconcileAccount() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (accountId: number): Promise<{ status: string; current_balance: string }> => {
      const res = await api.post(`/accounts/${accountId}/reconcile/`)
      return res.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['accounts'] })
    },
  })
}


