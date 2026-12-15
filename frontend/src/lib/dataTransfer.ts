import api from '@/lib/api'
import type { ExportFormat } from '@/types'

/** Download an export. `accountId` limits it to one account; omit for everything. */
export async function downloadExport(format: ExportFormat, accountId?: number | string): Promise<void> {
  const res = await api.get('/data/export/', {
    params: { fmt: format, ...(accountId ? { account: accountId } : {}) },
    responseType: 'blob',
  })
  const disposition = String(res.headers['content-disposition'] ?? '')
  const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `finance-tracer.${format === 'csv' ? 'zip' : 'json'}`
  const url = URL.createObjectURL(res.data as Blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
