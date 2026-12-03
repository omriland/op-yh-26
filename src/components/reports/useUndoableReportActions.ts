import { useCallback, useEffect, useRef, useState } from 'react'
import { useToast } from '../ui/Toast'
import type { UndoableRun } from '../../lib/reports/undoActions'
import { createUndoQueue, type PendingEntry, type UndoQueue } from '../../lib/reports/undoQueue'

/**
 * Runs report actions on click: the row leaves the list at once, an undo toast stays for the
 * undo window, and the write happens when the window ends. A refused write or an undo puts the row back. Leaving the report writes what waits.
 */
export function useUndoableReportActions(onCommitted: (run: UndoableRun) => void) {
  const { show, showUndo } = useToast()
  const [pending, setPending] = useState<PendingEntry[]>([])
  const queueRef = useRef<UndoQueue | null>(null)
  const onCommittedRef = useRef(onCommitted)

  useEffect(() => {
    onCommittedRef.current = onCommitted
  })

  if (queueRef.current === null) {
    queueRef.current = createUndoQueue({ onChange: setPending })
  }

  useEffect(() => {
    const queue = queueRef.current
    const writeWhatWaits = () => void queue?.flush()
    window.addEventListener('pagehide', writeWhatWaits)
    return () => {
      window.removeEventListener('pagehide', writeWhatWaits)
      writeWhatWaits()
    }
  }, [])

  const run = useCallback(
    (action: UndoableRun) => {
      const queue = queueRef.current
      if (!queue) return
      let dismissToast = () => {}
      const id = queue.schedule(action.meta, action.commit, {
        onCommitted: () => {
          dismissToast()
          onCommittedRef.current(action)
          show(action.successToast, 'done')
        },
        onFailed: () => {
          dismissToast()
          show(action.failToast, 'alert')
        },
        onUndone: () => dismissToast(),
      })
      dismissToast = showUndo({ message: action.message, onUndo: () => queue.undo(id) }).dismiss
    },
    [show, showUndo],
  )

  return { pending, run }
}
