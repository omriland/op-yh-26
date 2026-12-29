import { useCallback, useRef, useState } from 'react'
import type { Report } from '../../../../lib/reportBuilder/report'
import { ReportError } from '../../../../lib/reportBuilder/reportError'
import { readSharing, saveReport, shareReport } from '../../../../lib/reportBuilder/savedReports'
import type { Sharing } from '../../../../lib/reportBuilder/savedReports'
import type { SavedAs } from '../../../../lib/reportBuilder/savedState'

const NOT_SAVED = 'הדוח לא נשמר. הוא עדיין פתוח, ואפשר לנסות שוב.'
const NOBODY: Sharing = { withAll: false, managerIds: [] }

/** Which saved report the one on screen belongs to, and writing it. */
export function useSavedAs(onProblem: (message: string) => void) {
  const [savedAs, setSavedAs] = useState<SavedAs | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const isWriting = useRef(false)
  /** Changes when another report takes the screen, so a save that ends later does not mark the wrong one. */
  const turn = useRef(0)

  const belongTo = useCallback((saved: SavedAs | null) => {
    turn.current += 1
    setSavedAs(saved)
  }, [])

  /** Writes over `target`, or a new report without one. Resolves to whether all of it was written. */
  async function store(report: Report, target: SavedAs | null, sharing?: Sharing): Promise<boolean> {
    if (isWriting.current) return false
    isWriting.current = true
    setIsSaving(true)
    const startedAt = turn.current
    const mark = (id: string, shared: Sharing) => {
      if (turn.current === startedAt) setSavedAs({ id, isMine: true, ownerName: '', sharing: shared, report })
    }
    try {
      const id = await saveReport(target?.id ?? null, report)
      mark(id, target?.sharing ?? NOBODY)
      if (sharing) {
        try {
          await shareReport(id, sharing)
        } catch (error) {
          // Part of it may be written already, so the screen says what is true now.
          mark(id, await readSharing(id).catch(() => target?.sharing ?? NOBODY))
          throw error
        }
        mark(id, sharing)
      }
      return true
    } catch (error) {
      if (error instanceof ReportError && error.details.isGone && turn.current === startedAt) setSavedAs(null)
      onProblem(error instanceof ReportError ? error.message : NOT_SAVED)
      return false
    } finally {
      isWriting.current = false
      setIsSaving(false)
    }
  }

  return { savedAs, setSavedAs, belongTo, isSaving, store }
}
