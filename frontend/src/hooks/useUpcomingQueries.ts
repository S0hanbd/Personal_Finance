import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '@/lib/api'
import { invalidateMoney } from '@/lib/invalidate'
import type {
  UpcomingPayment,
  UpcomingSummary,
  CreateUpcomingPayload,
  PayUpcomingPayload,
} from '@/types'

function extractResults<T>(data: { results?: T[] } | T[]): T[] {
  if (Array.isArray(data)) return data
  if (data && Array.isArray(data.results)) return data.results
  return []
}

export function useUpcoming(statusFilter?: string) {
  return useQuery<UpcomingPayment[]>({
    queryKey: ['upcoming', statusFilter],
    queryFn: async () => {
      const res = await api.get('/upcoming/', {
        params: statusFilter ? { status: statusFilter } : {},
      })
      return extractResults<UpcomingPayment>(res.data)
    },
  })
}

export function useUpcomingSummary() {
  return useQuery<UpcomingSummary>({
    queryKey: ['upcoming', 'summary'],
    queryFn: async () => {
      const res = await api.get('/upcoming/summary/')
      return res.data
    },
  })
}

export function useCreateUpcoming() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (payload: CreateUpcomingPayload): Promise<UpcomingPayment> => {
      const res = await api.post('/upcoming/', payload)
      return res.data
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['upcoming'] }),
  })
}

export function useUpdateUpcoming() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...data }: Partial<CreateUpcomingPayload> & { id: number; status?: 'pending' | 'cancelled' }) => {
      const res = await api.patch(`/upcoming/${id}/`, data)
      return res.data as UpcomingPayment
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['upcoming'] }),
  })
}

export function useDeleteUpcoming() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`/upcoming/${id}/`)
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['upcoming'] }),
  })
}

export function usePayUpcoming() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...body }: PayUpcomingPayload): Promise<UpcomingPayment> => {
      const res = await api.post(`/upcoming/${id}/pay/`, body)
      return res.data
    },
    onSuccess: () => invalidateMoney(queryClient),
  })
}
