import { useEffect, useState } from 'react'
import { fetchShiftReopenedUntil } from '../../lib/shiftReopen'

/**
 * End of the super admin's reopen window on a shift, or null when there is none.
 * Pass a new `reloadKey` to read it again after the window changed.
 */
export function useShiftReopenedUntil(
  shiftId: string | null | undefined,
  reloadKey = 0,
): string | null {
  const [state, setState] = useState<{ shiftId: string | null; until: string | null }>({
    shiftId: null,
    until: null,
  })

  useEffect(() => {
    let active = true
    if (!shiftId) return undefined
    fetchShiftReopenedUntil(shiftId).then((until) => {
      if (active) setState({ shiftId, until })
    })
    return () => {
      active = false
    }
  }, [shiftId, reloadKey])

  return state.shiftId === shiftId ? state.until : null
}
