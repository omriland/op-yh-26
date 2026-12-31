import { useCallback, useEffect, useState } from 'react'
import { loadPendingDocuments, type PendingDocument } from '../../lib/documents/pendingDocuments'
import { keepKnownPending, withoutDismissed } from '../../lib/documents/pendingList'

/**
 * The signed-in member's unsigned mandatory items: undefined while they are first
 * being checked, null when they could not be loaded. `dismiss` takes an item off
 * the list until the page is loaded again, and checks the list once more.
 */
export function usePendingDocuments(userId: string | null) {
  const [loaded, setLoaded] = useState<{ userId: string; items: PendingDocument[] | null }>()
  const [dismissedIds, setDismissedIds] = useState<string[]>([])
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((value) => value + 1), [])
  useReloadOnReturn(reload)

  useEffect(() => {
    if (userId) return
    setLoaded(undefined)
    setDismissedIds([])
  }, [userId])

  useEffect(() => {
    if (!userId) return
    let active = true
    loadPendingDocuments()
      .catch((error: unknown) => {
        console.error('[pending documents] load failed', error)
        return null
      })
      .then((fetched) => {
        if (!active) return
        setLoaded((previous) => {
          const known = previous?.userId === userId ? previous.items : null
          return { userId, items: keepKnownPending(known, fetched) }
        })
      })
    return () => {
      active = false
    }
  }, [userId, attempt])

  const dismiss = useCallback(
    (documentId: string) => {
      setDismissedIds((ids) => [...ids, documentId])
      reload()
    },
    [reload],
  )
  // Another person's list never counts for this one.
  const pending =
    userId && loaded?.userId === userId ? withoutDismissed(loaded.items, dismissedIds) : undefined

  return { pending, dismiss }
}

/** A tab or installed app left open learns of new requests when it is returned to. */
function useReloadOnReturn(reload: () => void) {
  useEffect(() => {
    function reloadWhenVisible() {
      if (document.visibilityState === 'visible') reload()
    }
    document.addEventListener('visibilitychange', reloadWhenVisible)
    return () => document.removeEventListener('visibilitychange', reloadWhenVisible)
  }, [reload])
}
