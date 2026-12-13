import { QueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      retry: 1,
    },
  },
})

/** Log out locally: drop tokens, the persisted auth flag and all cached data. */
export function resetSession(): void {
  useAuthStore.getState().clearAuth()
  queryClient.clear()
}
