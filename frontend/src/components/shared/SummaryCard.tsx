import { cn } from '@/lib/utils'

interface SummaryCardProps {
  title: string
  value: string
  subtitle?: string
  variant?: 'default' | 'success' | 'warning' | 'danger'
  icon?: React.ElementType
  isLoading?: boolean
}

const ICON_TONE = {
  default: 'bg-muted text-foreground',
  success: 'bg-success/10 text-success',
  warning: 'bg-warning/10 text-warning',
  danger: 'bg-danger/10 text-danger',
} as const

/** Small stat tile in the shared card style; the variant only tints the icon. */
export function SummaryCard({ title, value, subtitle, variant = 'default', icon: Icon, isLoading = false }: SummaryCardProps) {
  return (
    <div className="card p-4" aria-busy={isLoading}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{title}</p>
        {Icon && (
          <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full', ICON_TONE[variant])} aria-hidden="true">
            <Icon size={16} />
          </span>
        )}
      </div>
      {isLoading
        ? <div className="mt-2 h-6 w-24 animate-pulse rounded bg-muted" aria-hidden="true" />
        : <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{value}</p>}
      {subtitle && <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>}
    </div>
  )
}
