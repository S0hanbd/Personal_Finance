/** 'overdue' is computed by the server for pending items past their due date. */
export type UpcomingStatus = 'pending' | 'paid' | 'overdue' | 'cancelled'
export type UpcomingPriority = 'urgent' | 'high' | 'medium' | 'low'

/** A one-off future payment (fee, planned purchase, ...). */
export interface UpcomingPayment {
  id: number
  name: string
  amount: string
  category?: number | null
  category_name?: string
  due_date: string
  priority: UpcomingPriority
  description?: string
  status: UpcomingStatus
  is_overdue: boolean
  paid_transaction?: number | null
  paid_at?: string | null
  created_at: string
  updated_at: string
}

export interface UpcomingSummary {
  total_pending: string
  total_paid: string
  pending_count: number
}

export interface CreateUpcomingPayload {
  name: string
  amount: string
  category?: number | null
  due_date: string
  priority: UpcomingPriority
  description?: string
}

export interface PayUpcomingPayload {
  id: number
  account_id: number
  payment_date?: string
  description?: string
  /** Actual amount paid, when it differs from the estimate. */
  amount?: string
}
