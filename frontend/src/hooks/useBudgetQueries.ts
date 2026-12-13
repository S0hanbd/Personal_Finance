import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '@/lib/api'
import type { BudgetPerformance, CreateMonthlyBudgetPayload } from '@/types'

export function useBudgetPerformance(year?: number, month?: number) {
  return useQuery<BudgetPerformance>({
    queryKey: ['budget-performance', year, month],
    queryFn: async () => {
      const params: Record<string, number> = {}
      if (year) params.year = year
      if (month) params.month = month
      const res = await api.get('/budgets/monthly/performance/', { params })
      return res.data
    },
  })
}

export function useUpsertMonthlyBudget() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (payload: CreateMonthlyBudgetPayload) => {
      const res = await api.post('/budgets/monthly/', payload)
      return res.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['budget-performance'] })
      queryClient.invalidateQueries({ queryKey: ['monthly-budgets'] })
    },
  })
}
