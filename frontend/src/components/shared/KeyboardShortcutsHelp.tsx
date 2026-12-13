import { Modal } from '@/components/ui/Modal'
import { type KeyboardShortcut } from '@/hooks/useKeyboardShortcuts'

interface KeyboardShortcutsHelpProps {
  isOpen: boolean
  onClose: () => void
  shortcuts: KeyboardShortcut[]
}

export function KeyboardShortcutsHelp({ isOpen, onClose, shortcuts }: KeyboardShortcutsHelpProps) {
  if (!isOpen) return null

  // Group shortcuts into navigation and actions
  const navShortcuts = shortcuts.filter(s => s.key.startsWith('G then'))
  const actionShortcuts = shortcuts.filter(s => !s.key.startsWith('G then'))

  return (
    <Modal title="Keyboard shortcuts" onClose={onClose} size="lg">
      <div className="space-y-5">
        {/* Navigation shortcuts */}
        <section>
          <h3 className="text-xs font-semibold text-muted-foreground mb-2">
            Navigation (press G, then the key)
          </h3>
          <dl className="space-y-1.5">
            {navShortcuts.map((shortcut) => (
              <div
                key={shortcut.label}
                className="flex items-center justify-between py-1.5 px-3 rounded-md hover:bg-muted/50"
              >
                <dt>
                  <span className="text-sm text-foreground">{shortcut.description}</span>
                </dt>
                <dd>
                  <kbd className="inline-flex items-center gap-0.5 px-2 py-0.5 text-xs font-mono font-medium text-foreground bg-muted rounded border border-border">
                    {shortcut.key}
                  </kbd>
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Action shortcuts */}
        <section>
          <h3 className="text-xs font-semibold text-muted-foreground mb-2">
            Actions
          </h3>
          <dl className="space-y-1.5">
            {actionShortcuts.map((shortcut) => (
              <div
                key={shortcut.label}
                className="flex items-center justify-between py-1.5 px-3 rounded-md hover:bg-muted/50"
              >
                <dt>
                  <span className="text-sm text-foreground">{shortcut.description}</span>
                </dt>
                <dd>
                  <kbd className="inline-flex items-center px-2 py-0.5 text-xs font-mono font-medium text-foreground bg-muted rounded border border-border">
                    {shortcut.key}
                  </kbd>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      {/* Footer */}
      <div className="sticky bottom-0 px-6 py-3 bg-muted/50 border-t border-border text-center">
        <p className="text-xs text-muted-foreground">
          Shortcuts are disabled while typing in input fields
        </p>
      </div>
    </Modal>
  )
}
