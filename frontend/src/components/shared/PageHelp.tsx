import { useState } from 'react'
import { CircleHelp } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'

export type PageHelpItem = readonly [question: string, answer: string]

interface PageHelpProps {
  /** Title of the help dialog, usually the page name. */
  title: string
  items: readonly PageHelpItem[]
}

/** The "?" button in a page header. Opens a dialog that explains the page. */
export function PageHelp({ title, items }: PageHelpProps) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        aria-label={`How ${title} works`}
        title="How it works"
        onClick={() => setOpen(true)}
        className="inline-flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <CircleHelp className="h-6 w-6" aria-hidden="true" />
      </button>

      {open && (
        <Modal title={`How ${title} works`} size="lg" onClose={() => setOpen(false)}>
          <dl className="space-y-4">
            {items.map(([question, answer]) => (
              <div key={question}>
                <dt className="text-base font-semibold">{question}</dt>
                <dd className="mt-0.5 text-base text-muted-foreground">{answer}</dd>
              </div>
            ))}
          </dl>
        </Modal>
      )}
    </>
  )
}
