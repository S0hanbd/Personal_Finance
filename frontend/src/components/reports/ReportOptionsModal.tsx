import { useState } from 'react'
import { Settings2 } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import type {
  ReportOptions,
  ReportSection,
  ReportColumn,
  ExportFilters,
} from '@/types'
import { COLUMN_LABELS, SECTION_LABELS, DEFAULT_REPORT_OPTIONS } from '@/types'

const STORAGE_KEY = 'report_options'

function loadSavedOptions(): ReportOptions {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved) {
      return JSON.parse(saved) as ReportOptions
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_REPORT_OPTIONS }
}

function saveOptions(options: ReportOptions) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(options))
  } catch {
    // ignore
  }
}

/** Mounts the dialog only while open, so saved options are re-read on every open. */
export function ReportOptionsModal({
  isOpen,
  onClose,
  onGenerate,
}: {
  isOpen: boolean
  onClose: () => void
  onGenerate: (options: ReportOptions) => Promise<void>
}) {
  return isOpen ? <ReportOptionsDialog onClose={onClose} onGenerate={onGenerate} /> : null
}

function ReportOptionsDialog({ onClose, onGenerate }: { onClose: () => void; onGenerate: (options: ReportOptions) => Promise<void> }) {
  const [options, setOptions] = useState<ReportOptions>(loadSavedOptions)
  const [loading, setLoading] = useState(false)

  const toggle = <K extends 'sections' | 'columns'>(key: K, value: ReportOptions[K][number]) =>
    setOptions((prev) => {
      const list = prev[key] as ReportOptions[K][number][]
      return { ...prev, [key]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value] }
    })
  const toggleSection = (section: ReportSection) => toggle('sections', section)
  const toggleColumn = (column: ReportColumn) => toggle('columns', column)
  const toggleCharts = () => setOptions((prev) => ({ ...prev, include_charts: !prev.include_charts }))

  const updateFilter = (key: keyof ExportFilters, value: string | undefined) => {
    setOptions((prev) => {
      const filters = { ...(prev.filters || {}) }
      if (value === '' || value === undefined) {
        delete filters[key]
      } else {
        (filters as Record<string, string>)[key] = value
      }
      return { ...prev, filters: Object.keys(filters).length ? filters : undefined }
    })
  }

  const handleGenerate = async () => {
    // Ensure at least one section and one column
    const finalOptions = {
      ...options,
      sections: options.sections.length ? options.sections : DEFAULT_REPORT_OPTIONS.sections,
      columns: options.columns.length ? options.columns : DEFAULT_REPORT_OPTIONS.columns,
    }
    saveOptions(finalOptions)
    setLoading(true)
    try {
      await onGenerate(finalOptions)
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal title="Customize report" onClose={onClose} size="lg">
      {/* Sections */}
      <fieldset className="mb-6">
        <legend className="text-sm font-medium text-foreground mb-2 flex items-center gap-1">
          <Settings2 className="h-4 w-4" />
          Sections
        </legend>
        <div className="space-y-2">
          {(Object.entries(SECTION_LABELS) as [ReportSection, string][]).map(([key, label]) => (
            <label
              key={key}
              className="flex items-center gap-2 cursor-pointer min-h-[24px]"
            >
              <input
                type="checkbox"
                checked={options.sections.includes(key)}
                onChange={() => toggleSection(key)}
                className="h-4 w-4 rounded border-border"
              />
              <span className="text-sm text-foreground">{label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {/* Columns */}
      <fieldset className="mb-6">
        <legend className="text-sm font-medium text-foreground mb-2">Columns</legend>
        <div className="grid grid-cols-2 gap-2">
          {(Object.entries(COLUMN_LABELS) as [ReportColumn, string][]).map(([key, label]) => (
            <label
              key={key}
              className="flex items-center gap-2 cursor-pointer min-h-[24px]"
            >
              <input
                type="checkbox"
                checked={options.columns.includes(key)}
                onChange={() => toggleColumn(key)}
                className="h-4 w-4 rounded border-border"
              />
              <span className="text-sm text-foreground">{label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {/* Charts toggle */}
      <fieldset className="mb-6">
        <legend className="text-sm font-medium text-foreground mb-2">Charts</legend>
        <label className="flex items-center gap-2 cursor-pointer min-h-[24px]">
          <input
            type="checkbox"
            checked={options.include_charts}
            onChange={toggleCharts}
            className="h-4 w-4 rounded border-border"
          />
          <span className="text-sm text-foreground">Include charts in report</span>
        </label>
      </fieldset>

      {/* Filters */}
      <fieldset className="mb-6">
        <legend className="text-sm font-medium text-foreground mb-2">Filters</legend>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-muted-foreground mb-1">Start Date</label>
            <input
              type="date"
              value={options.filters?.start_date ?? ''}
              onChange={(e) => updateFilter('start_date', e.target.value || undefined)}
              className="input"
            />
          </div>
          <div>
            <label className="block text-xs text-muted-foreground mb-1">End Date</label>
            <input
              type="date"
              value={options.filters?.end_date ?? ''}
              onChange={(e) => updateFilter('end_date', e.target.value || undefined)}
              className="input"
            />
          </div>
        </div>
      </fieldset>

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} disabled={loading} className="btn-secondary">Cancel</button>
        <button type="button" onClick={handleGenerate} disabled={loading} className="btn-primary">
          {loading ? 'Generating…' : 'Generate report'}
        </button>
      </div>
    </Modal>
  )
}
