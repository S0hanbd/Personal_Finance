import { Link, useLocation } from 'react-router-dom'
import { Plus, LogOut, Settings, Menu } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'

const PAGE_TITLES: Record<string, string> = {
  '/dashboard': 'Home',
  '/transactions': 'Transactions',
  '/accounts': 'Accounts',
  '/budget': 'Plan',
  '/upcoming': 'Plan',
  '/bills': 'Plan',
  '/people': 'People',
  '/projects': 'Projects',
  '/analytics': 'Analytics',
  '/settings': 'Settings',
}

interface HeaderProps {
  onQuickAdd: () => void
  onToggleMobileNav: () => void
}

export function Header({ onQuickAdd, onToggleMobileNav }: HeaderProps) {
  const { user, logout } = useAuth()
  const { pathname } = useLocation()

  return (
    <header className="sticky top-0 z-20 border-b border-border bg-white px-4 py-3 sm:px-6 lg:px-8">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            onClick={onToggleMobileNav}
            className="-ml-2 rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden"
            aria-label="Open navigation menu"
          >
            <Menu size={20} />
          </button>
          <p className="text-lg font-semibold tracking-tight text-foreground">{PAGE_TITLES[pathname] ?? ''}</p>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={onQuickAdd} className="btn-primary hidden lg:inline-flex" title="Shortcut: E">
            <Plus size={16} aria-hidden="true" />
            Record transaction
          </button>
          {user && (
            <div className="flex items-center gap-1 border-l border-border pl-2">
              <Link
                to="/settings"
                aria-label={`Settings (signed in as ${user.username})`}
                title={`Settings · ${user.username}`}
                className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Settings size={18} aria-hidden="true" />
              </Link>
              <button
                onClick={logout}
                title="Sign out"
                aria-label="Sign out"
                className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-danger/10 hover:text-danger"
              >
                <LogOut size={18} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
