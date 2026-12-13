import { useState, useCallback, useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { Toaster } from 'sonner'
import { ErrorBoundary } from 'react-error-boundary'
import { cn } from '@/lib/utils'
import { Sidebar, MobileNav, PlanTabs, PLAN_PATHS } from './Sidebar'
import { Header } from './Header'
import { QuickAddModal } from '@/components/transactions/QuickAddModal'
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts'
import { KeyboardShortcutsHelp } from '@/components/shared/KeyboardShortcutsHelp'
import { useQuickAdd } from '@/store/quickAddStore'

function ErrorBoundaryFallback({ error, resetErrorBoundary }: { error: unknown; resetErrorBoundary: () => void }) {
  const errorMessage = error instanceof Error ? error.message : String(error)
  return (
    <div role="alert" className="flex flex-col items-center justify-center py-12 text-center">
      <div className="w-16 h-16 bg-danger/10 rounded-full flex items-center justify-center mb-4" aria-hidden="true">
        <span className="text-2xl">⚠️</span>
      </div>
      <h3 className="text-lg font-semibold text-foreground mb-2">Something went wrong</h3>
      <p className="text-sm text-muted-foreground max-w-sm mb-4">{errorMessage}</p>
      <button
        onClick={resetErrorBoundary}
        className="btn-primary"
      >
        Try again
      </button>
    </div>
  )
}

export function AppLayout() {
  const quickAdd = useQuickAdd()
  const { pathname } = useLocation()
  const [isHelpOpen, setIsHelpOpen] = useState(false)
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const openQuickAdd = quickAdd.open

  const handleCloseMobileNav = useCallback(() => setIsMobileNavOpen(false), [])

  // Close mobile nav on Escape key
  useEffect(() => {
    if (!isMobileNavOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleCloseMobileNav()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isMobileNavOpen, handleCloseMobileNav])

  const { shortcuts } = useKeyboardShortcuts({
    onQuickAddExpense: useCallback(() => openQuickAdd({ tab: 'expense' }), [openQuickAdd]),
    onQuickAddIncome: useCallback(() => openQuickAdd({ tab: 'income' }), [openQuickAdd]),
    onQuickAddTransfer: useCallback(() => openQuickAdd({ tab: 'transfer' }), [openQuickAdd]),
    onToggleHelp: useCallback(() => setIsHelpOpen((prev) => !prev), []),
  })

  return (
    <div className="min-h-screen bg-background">
      {/* Skip Navigation Link — WCAG 2.4.1 Bypass Blocks */}
      <a
        href="#main-content"
        className="absolute top-0 left-0 z-50 -translate-y-full rounded-br-lg bg-primary px-4 py-2 text-sm font-medium text-white focus:translate-y-0"
      >
        Skip to main content
      </a>

      <Toaster position="top-right" duration={4000} />

      <Sidebar collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed((prev) => !prev)} />
      <MobileNav isOpen={isMobileNavOpen} onClose={handleCloseMobileNav} />
      <div className={cn('flex flex-col min-h-screen', sidebarCollapsed ? 'lg:pl-16' : 'lg:pl-64')}>
        <Header onQuickAdd={() => openQuickAdd()} onToggleMobileNav={() => setIsMobileNavOpen(true)} />
        <main id="main-content" className="flex-1" tabIndex={-1}>
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 lg:pb-8">
            {PLAN_PATHS.includes(pathname) && <PlanTabs />}
            <ErrorBoundary FallbackComponent={ErrorBoundaryFallback} resetKeys={[pathname]}>
              <Outlet />
            </ErrorBoundary>
          </div>
        </main>
      </div>

      {/* Mobile: floating add button (the header button is icon-only there) */}
      <button
        type="button"
        onClick={() => openQuickAdd()}
        aria-label="Record transaction"
        className="fixed bottom-5 right-5 z-30 inline-flex h-14 w-14 items-center justify-center rounded-full bg-primary text-white shadow-lg hover:bg-primary/90 lg:hidden"
      >
        <Plus size={24} aria-hidden="true" />
      </button>

      {/* The one quick-add dialog; mounted only while open so each open starts fresh */}
      {quickAdd.isOpen && (
        <QuickAddModal
          key={quickAdd.editing?.id ?? quickAdd.tab}
          initialTab={quickAdd.tab}
          initialAccountId={quickAdd.accountId}
          editing={quickAdd.editing}
          onClose={quickAdd.close}
        />
      )}

      <KeyboardShortcutsHelp isOpen={isHelpOpen} onClose={() => setIsHelpOpen(false)} shortcuts={shortcuts} />
    </div>
  )
}
