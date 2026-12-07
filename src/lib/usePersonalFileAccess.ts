import { useEffect, useState } from 'react'
import { fetchCanManagePersonalFiles } from './personalFile'

export type PersonalFileAccessStatus = 'loading' | 'allowed' | 'denied'

type AccessResult = { userId: string; status: 'allowed' | 'denied' }

const CHECK_ATTEMPTS = 3
const RETRY_DELAY_MS = 1000

function waitBeforeRetry(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
}

/** A failed check is tried again a few times, so one dropped request does not deny access. */
async function checkAccessWithRetry(isActive: () => boolean): Promise<AccessResult['status']> {
  for (let attempt = 1; attempt <= CHECK_ATTEMPTS; attempt += 1) {
    try {
      return (await fetchCanManagePersonalFiles()) ? 'allowed' : 'denied'
    } catch {
      if (attempt === CHECK_ATTEMPTS || !isActive()) break
      await waitBeforeRetry()
    }
  }
  return 'denied'
}

/**
 * Asks the database once per signed-in user whether they are on the personal
 * file list. A check that keeps failing counts as denied.
 */
export function usePersonalFileAccess(userId: string | null): PersonalFileAccessStatus {
  const [result, setResult] = useState<AccessResult | null>(null)

  useEffect(() => {
    if (!userId) return
    let active = true
    void checkAccessWithRetry(() => active).then((status) => {
      if (active) setResult({ userId, status })
    })
    return () => {
      active = false
    }
  }, [userId])

  if (!userId || result?.userId !== userId) return 'loading'
  return result.status
}
