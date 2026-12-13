/**
 * Chart colours live here (Recharts needs raw values, TSX must not hold hex).
 * Category colours are keyed by name so a category looks the same in every chart.
 */
export const CHART = {
  grid: '#E2E8F0',
  axis: '#64748B',
  income: '#16A34A',
  expense: '#DC2626',
  net: '#172554',
  warning: '#D97706',
  tooltip: { borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12px' },
} as const

export const SERIES_COLORS = ['#172554', '#16A34A', '#D97706', '#DC2626', '#64748B', '#0891B2', '#7C3AED', '#EA580C', '#4F46E5', '#C026D3']

export function categoryColor(name: string): string {
  let hash = 0
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return SERIES_COLORS[hash % SERIES_COLORS.length]
}
