import { useEffect, useState } from 'react'
import { fetchCanManagePersonalFiles } from './personalFile'

export type PersonalFileAccessStatus = 'loading' | 'allowed' | 'denied'

type AccessResult = { userId: string; status: 'allowed' | 'denied' }

/**
 * Asks the database once per signed-in user whether they are on the personal
 * file list. A failed check counts as denied.
 */
export function usePersonalFileAccess(userId: string | null): PersonalFileAccessStatus {
  const [result, setResult] = useState<AccessResult | null>(null)

  useEffect(() => {
    if (!userId) return
    let active = true
    fetchCanManagePersonalFiles()
      .then((allowed): AccessResult['status'] => (allowed ? 'allowed' : 'denied'))
      .catch((): AccessResult['status'] => 'denied')
      .then((status) => {
        if (active) setResult({ userId, status })
      })
    return () => {
      active = false
    }
  }, [userId])

  if (!userId || result?.userId !== userId) return 'loading'
  return result.status
}
