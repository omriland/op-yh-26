import { useEffect, useState } from 'react'
import { fetchCanManagePersonalFiles } from './personalFile'
import { checkAccessWithRetry, type PersonalFileAccessCheckResult } from './personalFileAccessCheck'

export type PersonalFileAccessStatus = 'loading' | 'allowed' | 'denied'

type AccessResult = { userId: string; status: PersonalFileAccessCheckResult }

const RETRY_DELAY_MS = 1000

function waitBeforeRetry(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
}

/**
 * Asks the database whether the signed-in user is on the personal file list.
 * A confirmed answer is kept. A check that failed is tried again when the
 * window regains focus; until then it counts as denied.
 */
export function usePersonalFileAccess(userId: string | null): PersonalFileAccessStatus {
  const [result, setResult] = useState<AccessResult | null>(null)
  const [recheck, setRecheck] = useState(0)
  const needsRecheck = result?.userId === userId && result?.status === 'error'

  useEffect(() => {
    if (!userId) return
    let active = true
    void checkAccessWithRetry({
      fetchAccess: fetchCanManagePersonalFiles,
      wait: waitBeforeRetry,
      isActive: () => active,
    }).then((status) => {
      if (active) setResult({ userId, status })
    })
    return () => {
      active = false
    }
  }, [userId, recheck])

  useEffect(() => {
    if (!needsRecheck) return
    const onFocus = () => setRecheck((n) => n + 1)
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [needsRecheck])

  if (!userId || result?.userId !== userId) return 'loading'
  return result.status === 'allowed' ? 'allowed' : 'denied'
}
