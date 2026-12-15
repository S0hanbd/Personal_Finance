import { useRef, useState } from 'react'
import { AlertCircle, Check, Download, Upload } from 'lucide-react'
import { useAccounts } from '@/hooks/useFinanceQueries'
import { useImportData } from '@/hooks/useDataTransfer'
import { downloadExport } from '@/lib/dataTransfer'
import { getApiError } from '@/lib/api'
import { formatMoney } from '@/lib/money'
import type { ExportFormat, ImportReport } from '@/types'

const TABLE_LABELS: Record<string, string> = {
  accounts: 'Accounts',
  categories: 'Categories',
  income_sources: 'Income sources',
  projects: 'Projects',
  project_items: 'Project items',
  transactions: 'Transactions',
  transfers: 'Transfers',
  people: 'People',
  loans: 'Loans',
  loan_settlements: 'Loan repayments & collections',
  budgets: 'Budgets',
  budget_allocations: 'Budget categories',
  recurring_bills: 'Recurring bills',
  upcoming_payments: 'Upcoming payments',
}

const REFERENCE_LABELS: Record<string, string> = {
  categories: 'categories',
  income_sources: 'income sources',
  people: 'people',
}

function ExportSection() {
  const { data: accounts = [] } = useAccounts()
  const [scope, setScope] = useState('all')
  const [format, setFormat] = useState<ExportFormat>('json')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleDownload = async () => {
    setBusy(true)
    setError(null)
    try {
      await downloadExport(format, scope === 'all' ? undefined : scope)
    } catch {
      setError('Could not download the file. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card space-y-4 p-4 sm:p-6" aria-labelledby="export-title">
      <div>
        <h3 id="export-title" className="text-base font-semibold text-foreground">Export your data</h3>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Download a copy to keep as a backup, or before removing an account.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="export-scope" className="label">What to export</label>
          <select id="export-scope" value={scope} onChange={(e) => setScope(e.target.value)} className="input">
            <option value="all">Everything</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>Only {a.name}</option>
            ))}
          </select>
        </div>
        <fieldset>
          <legend className="label">File type</legend>
          <div className="flex gap-4 pt-1.5">
            {([['json', 'JSON'], ['csv', 'CSV (zip of spreadsheets)']] as const).map(([value, label]) => (
              <label key={value} className="flex items-center gap-2 text-sm text-foreground">
                <input type="radio" name="export-format" value={value} checked={format === value} onChange={() => setFormat(value)} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      {scope !== 'all' && (
        <p className="text-xs text-muted-foreground">
          Includes this account's transactions, its transfers, and loans that have a repayment or collection on it. Loans
          with nothing repaid yet are only in the full export.
        </p>
      )}
      {error && (
        <p role="alert" className="flex items-center gap-2 text-sm text-danger">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />{error}
        </p>
      )}
      <div className="flex justify-end">
        <button type="button" onClick={handleDownload} disabled={busy} className="btn-primary">
          <Download className="h-4 w-4" aria-hidden="true" />
          {busy ? 'Preparing…' : 'Download'}
        </button>
      </div>
    </section>
  )
}

function Report({ report }: { report: ImportReport }) {
  const rows = Object.entries(report.tables).filter(([, s]) => s.added + s.duplicates + s.matched + s.problems > 0)
  const references = Object.entries(report.created_from_references)
    .map(([key, count]) => `${count} ${REFERENCE_LABELS[key] ?? key}`)
    .join(', ')

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              <th scope="col" className="py-2 pr-3 font-medium">Data</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">{report.dry_run ? 'Will be added' : 'Added'}</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Already there</th>
              <th scope="col" className="py-2 pl-3 text-right font-medium">Problems</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map(([table, s]) => (
              <tr key={table}>
                <th scope="row" className="py-2 pr-3 font-medium text-foreground">{TABLE_LABELS[table] ?? table}</th>
                <td className="px-3 py-2 text-right tabular-nums">{s.added}</td>
                <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{s.duplicates + s.matched}</td>
                <td className={`py-2 pl-3 text-right tabular-nums ${s.problems ? 'font-semibold text-danger' : 'text-muted-foreground'}`}>{s.problems}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {references && (
        <p className="text-xs text-muted-foreground">Also {report.dry_run ? 'creates' : 'created'} from names used in the file: {references}.</p>
      )}
      {report.balance_changes.length > 0 && (
        <div>
          <p className="text-sm font-medium text-foreground">{report.dry_run ? 'Account balances will change' : 'Account balances changed'}</p>
          <ul className="mt-1 space-y-0.5 text-sm text-muted-foreground">
            {report.balance_changes.map((c) => (
              <li key={c.account}>
                {c.account}: {c.before === null ? 'new account' : formatMoney(c.before)} → <span className="font-medium tabular-nums text-foreground">{formatMoney(c.after)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {report.problem_count > 0 && (
        <div role="alert" className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm">
          <p className="font-medium text-danger">
            {report.problem_count} row{report.problem_count === 1 ? '' : 's'} can't be imported and will be skipped:
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-foreground">
            {report.problems.map((p) => <li key={p} className="break-words">{p}</li>)}
          </ul>
          {report.problem_count > report.problems.length && (
            <p className="mt-1 text-xs text-muted-foreground">…and {report.problem_count - report.problems.length} more.</p>
          )}
        </div>
      )}
    </div>
  )
}

function ImportSection() {
  const importMutation = useImportData()
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<ImportReport | null>(null)
  const [done, setDone] = useState<ImportReport | null>(null)
  const [error, setError] = useState<string | null>(null)

  const reset = () => {
    setFile(null)
    setPreview(null)
    setError(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  const handleChoose = (e: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0]
    if (!chosen) return
    setFile(chosen)
    setPreview(null)
    setDone(null)
    setError(null)
    importMutation.mutate(
      { file: chosen, dryRun: true },
      { onSuccess: setPreview, onError: (err) => setError(getApiError(err, 'Could not read this file.')) },
    )
  }

  const handleImport = () => {
    if (!file) return
    setError(null)
    importMutation.mutate(
      { file, dryRun: false },
      {
        onSuccess: (report) => { reset(); setDone(report) },
        onError: (err) => setError(getApiError(err, 'The import failed and nothing was changed.')),
      },
    )
  }

  const addedTotal = preview ? Object.values(preview.tables).reduce((sum, s) => sum + s.added, 0) : 0
  const addedDone = done ? Object.values(done.tables).reduce((sum, s) => sum + s.added, 0) : 0

  return (
    <section className="card space-y-4 p-4 sm:p-6" aria-labelledby="import-title">
      <div>
        <h3 id="import-title" className="text-base font-semibold text-foreground">Import data</h3>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Add data from a file you exported here (JSON or zip of CSVs), or a CSV of transactions with the columns account,
          transaction_date, transaction_type, amount and description.
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          An import only adds. It never changes or deletes what you have: accounts and people with the same name are reused, and
          rows you already have are skipped. You see a preview first.
        </p>
      </div>

      <div>
        <label htmlFor="import-file" className="label">File</label>
        <input
          ref={inputRef}
          id="import-file"
          type="file"
          accept=".json,.zip,.csv"
          onChange={handleChoose}
          disabled={importMutation.isPending}
          className="block w-full text-sm text-foreground file:mr-3 file:rounded-lg file:border file:border-border file:bg-white file:px-3 file:py-1.5 file:text-sm file:font-medium hover:file:bg-muted"
        />
      </div>

      <div aria-live="polite" className="space-y-4">
        {importMutation.isPending && <p className="text-sm text-muted-foreground">{preview ? 'Importing…' : 'Reading the file…'}</p>}
        {error && (
          <p role="alert" className="flex items-start gap-2 text-sm text-danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{error}
          </p>
        )}
        {preview && <Report report={preview} />}
        {done && (
          <div role="status" className="space-y-3 rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">
            <p className="flex items-center gap-2 font-medium"><Check className="h-4 w-4" aria-hidden="true" />Imported {addedDone} item{addedDone === 1 ? '' : 's'}.</p>
          </div>
        )}
        {done && <Report report={done} />}
      </div>

      {preview && (
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={reset} disabled={importMutation.isPending} className="btn-secondary">Cancel</button>
          <button type="button" onClick={handleImport} disabled={importMutation.isPending || addedTotal === 0} className="btn-primary">
            <Upload className="h-4 w-4" aria-hidden="true" />
            {addedTotal === 0 ? 'Nothing new to import' : `Import ${addedTotal} item${addedTotal === 1 ? '' : 's'}`}
          </button>
        </div>
      )}
    </section>
  )
}

export function DataSettings() {
  return (
    <div className="max-w-3xl space-y-6">
      <ExportSection />
      <ImportSection />
    </div>
  )
}
