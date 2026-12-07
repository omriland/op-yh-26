import { useEffect, useState, type ReactNode } from 'react'
import { DISMISSED_VERSION_KEY } from '../../src/lib/appVersion'

const NEWER_VERSION_ID = 'story-newer-version'

// Answers the app's /version.json poll with a newer version, so the update notice shows.
export function NewerVersionAnnounced({ children }: { children: ReactNode }) {
  const [originalFetch] = useState(() => {
    const original = window.fetch
    sessionStorage.removeItem(DISMISSED_VERSION_KEY)
    window.fetch = (input, init) =>
      String(input).startsWith('/version.json')
        ? Promise.resolve(Response.json({ id: NEWER_VERSION_ID }))
        : original(input, init)
    return original
  })
  useEffect(() => {
    return () => {
      window.fetch = originalFetch
    }
  }, [originalFetch])
  return <>{children}</>
}
