import { useCallback, useEffect, useState } from 'react'

export interface CountItem { id: string; category: number; amount: string; note?: string }
export interface CountDraft { counted: string; items: CountItem[] }

const EMPTY: CountDraft = { counted: '', items: [] }
const key = (accountId: number) => `count-draft-${accountId}`

function load(accountId: number): CountDraft {
  try {
    const raw = localStorage.getItem(key(accountId))
    return raw ? { ...EMPTY, ...JSON.parse(raw) } : EMPTY
  } catch {
    return EMPTY
  }
}

/** A count in progress, kept in this browser per account until confirmed or discarded. */
export function useCountDraft(accountId: number) {
  const [draft, setDraft] = useState<CountDraft>(() => load(accountId))

  useEffect(() => {
    if (draft === EMPTY) localStorage.removeItem(key(accountId))
    else localStorage.setItem(key(accountId), JSON.stringify(draft))
  }, [accountId, draft])

  const clear = useCallback(() => setDraft(EMPTY), [])
  /** Undo a discard; also writes storage, as the panel may be gone by then. */
  const restore = useCallback((previous: CountDraft) => {
    localStorage.setItem(key(accountId), JSON.stringify(previous))
    setDraft(previous)
  }, [accountId])
  return { draft, setDraft, clear, restore }
}
