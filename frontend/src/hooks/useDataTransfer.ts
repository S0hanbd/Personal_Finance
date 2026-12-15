import { useMutation, useQueryClient } from '@tanstack/react-query'
import api from '@/lib/api'
import type { ImportReport } from '@/types'

/** Preview (`dryRun: true`, nothing is saved) or run an import of a JSON / CSV-zip / CSV file. */
export function useImportData() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ file, dryRun }: { file: File; dryRun: boolean }): Promise<ImportReport> => {
      const body = new FormData()
      body.append('file', file)
      body.append('dry_run', dryRun ? 'true' : 'false')
      const res = await api.post('/data/import/', body, { headers: { 'Content-Type': 'multipart/form-data' } })
      return res.data
    },
    onSuccess: (report) => {
      if (!report.dry_run) queryClient.invalidateQueries()
    },
  })
}
