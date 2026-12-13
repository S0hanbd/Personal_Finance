import { Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'

interface DeleteDialogProps {
  title: string
  description: string
  onConfirm: () => void
  onCancel: () => void
  isPending?: boolean
}

/** Delete confirmation built on the shared Modal (Escape cancels, focus is trapped). */
export function DeleteDialog({ title, description, onConfirm, onCancel, isPending }: DeleteDialogProps) {
  return (
    <Modal title={title} description="This cannot be undone." onClose={onCancel} size="sm">
      <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={isPending} className="btn-secondary">
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={isPending}
          className="btn-primary bg-danger hover:bg-danger/90"
        >
          {isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {isPending ? 'Deleting…' : 'Delete'}
        </button>
      </div>
    </Modal>
  )
}
