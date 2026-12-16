export const APP_NAME = 'FinanceTracer'

export const ROUTES = {
  dashboard: '/dashboard',
  transactions: '/transactions',
  newTransaction: '/transactions/new',
  accounts: '/accounts',
  account: (id: string | number) => `/accounts/${id}`,
  count: '/count',
  bills: '/bills',
  upcoming: '/upcoming',
  budget: '/budget',
  people: '/people',
  analytics: '/analytics',
  projects: '/projects',
  project: (id: string | number) => `/projects/${id}`,
  settings: '/settings',
  login: '/login',
  register: '/register',
} as const
