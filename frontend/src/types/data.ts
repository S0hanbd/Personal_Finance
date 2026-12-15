export interface ImportTableStats {
  added: number
  duplicates: number
  matched: number
  problems: number
}

export interface ImportReport {
  dry_run: boolean
  tables: Record<string, ImportTableStats>
  problems: string[]
  problem_count: number
  created_from_references: Record<string, number>
  balance_changes: Array<{ account: string; before: string | null; after: string }>
}

export type ExportFormat = 'json' | 'csv'
