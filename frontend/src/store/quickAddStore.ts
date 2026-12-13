import { create } from 'zustand'
import type { Transaction } from '@/types'

export type QuickAddTab = 'expense' | 'income' | 'transfer'

interface QuickAddState {
  isOpen: boolean
  tab: QuickAddTab
  accountId?: string
  editing?: Transaction
  /** Open the single app-wide quick-add dialog (mounted in AppLayout). */
  open: (opts?: { tab?: QuickAddTab; accountId?: string; editing?: Transaction }) => void
  close: () => void
}

export const useQuickAdd = create<QuickAddState>()((set) => ({
  isOpen: false,
  tab: 'expense',
  open: ({ tab = 'expense', accountId, editing } = {}) => set({ isOpen: true, tab, accountId, editing }),
  close: () => set({ isOpen: false, editing: undefined, accountId: undefined }),
}))
