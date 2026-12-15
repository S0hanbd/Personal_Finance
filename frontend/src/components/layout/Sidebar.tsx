import { Link, NavLink, useLocation } from 'react-router-dom'
import {
  Home,
  ArrowLeftRight,
  Wallet,
  Calculator,
  CalendarRange,
  Users,
  FolderKanban,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { APP_NAME } from '@/lib/constants'

/** Pages grouped under "Plan"; they share the tab strip below. */
export const PLAN_TABS = [
  { label: 'Budget', path: '/budget' },
  { label: 'Upcoming', path: '/upcoming' },
  { label: 'Bills', path: '/bills' },
]
export const PLAN_PATHS = PLAN_TABS.map((t) => t.path)

const NAV_ITEMS = [
  { label: 'Home', path: '/dashboard', Icon: Home },
  { label: 'Transactions', path: '/transactions', Icon: ArrowLeftRight },
  { label: 'Accounts', path: '/accounts', Icon: Wallet },
  { label: 'Count', path: '/count', Icon: Calculator },
  { label: 'Plan', path: '/budget', Icon: CalendarRange },
  { label: 'People', path: '/people', Icon: Users },
  { label: 'Projects', path: '/projects', Icon: FolderKanban },
]

/** 'dark' = navy desktop sidebar, 'light' = white mobile drawer. */
const TONES = {
  dark: { active: 'bg-white/15 text-white', idle: 'text-white/85 hover:bg-white/10 hover:text-white', focus: 'focus-visible:outline-white' },
  light: { active: 'bg-primary/10 text-primary font-semibold', idle: 'text-foreground hover:bg-muted', focus: '' },
} as const

function NavItems({ tone, collapsed = false, onNavigate }: { tone: keyof typeof TONES; collapsed?: boolean; onNavigate?: () => void }) {
  const { pathname } = useLocation()
  const t = TONES[tone]
  return (
    <ul className="space-y-1">
      {NAV_ITEMS.map(({ label, path, Icon }) => {
        const isActive = pathname === path || (label === 'Plan' && PLAN_PATHS.includes(pathname))
        return (
          <li key={label}>
            <Link
              to={path}
              onClick={onNavigate}
              title={collapsed ? label : undefined}
              aria-label={collapsed ? label : undefined}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors',
                collapsed && 'justify-center px-0',
                t.focus,
                isActive ? t.active : t.idle,
              )}
            >
              <Icon size={18} aria-hidden="true" />
              {!collapsed && label}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

/** Tab strip shown above Budget / Upcoming / Bills (rendered by AppLayout). */
export function PlanTabs() {
  return (
    <nav aria-label="Plan" className="mb-6 flex gap-1 border-b border-border">
      {PLAN_TABS.map(({ label, path }) => (
        <NavLink
          key={path}
          to={path}
          className={({ isActive }) =>
            cn(
              '-mb-px border-b-2 px-4 py-2 text-sm font-medium transition-colors',
              isActive ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground',
            )
          }
        >
          {label}
        </NavLink>
      ))}
    </nav>
  )
}

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  return (
    <aside
      className={cn(
        'hidden lg:flex flex-col bg-primary fixed inset-y-0 left-0 z-30 transition-[width] duration-200',
        collapsed ? 'w-16' : 'w-64',
      )}
    >
      <div className={cn('flex items-center border-b border-white/15 py-5', collapsed ? 'justify-center' : 'px-6')}>
        <span className="text-lg font-bold text-white tracking-tight" title={APP_NAME}>
          {collapsed ? APP_NAME.charAt(0) : APP_NAME}
        </span>
      </div>

      <nav className={cn('flex-1 overflow-y-auto py-4', collapsed ? 'px-2' : 'px-3')} aria-label="Main navigation">
        <NavItems tone="dark" collapsed={collapsed} />
      </nav>

      <div className={cn('flex items-center border-t border-white/15 px-3 py-3', collapsed ? 'justify-center' : 'justify-between')}>
        {!collapsed && (
          <p className="text-xs text-white/75">
            Press <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-white">?</kbd> for shortcuts
          </p>
        )}
        <button
          onClick={onToggle}
          className="rounded-lg p-1.5 text-white/75 hover:bg-white/10 hover:text-white focus-visible:outline-white"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      </div>
    </aside>
  )
}

export function MobileNav({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  if (!isOpen) return null

  return (
    <>
      <div className="fixed inset-0 bg-black/40 z-40 lg:hidden" onClick={onClose} aria-hidden="true" />
      <aside
        className="fixed left-0 top-0 z-50 flex h-full w-64 flex-col bg-white shadow-lg lg:hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Navigation menu"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <span className="text-lg font-bold text-foreground tracking-tight">{APP_NAME}</span>
          <button
            onClick={onClose}
            autoFocus
            className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Close navigation menu"
          >
            <X size={18} />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Mobile navigation">
          <NavItems tone="light" onNavigate={onClose} />
        </nav>
      </aside>
    </>
  )
}
