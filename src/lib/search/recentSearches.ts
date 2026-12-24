/**
 * Recent searches live on this device only (they hold names), newest first, and each
 * user has their own list: people share computers.
 */
export function recentSearchesKey(userId: string | undefined): string {
  return `yahpaz.search.recent.v1.${userId ?? 'none'}`
}
export const RECENT_SEARCHES_MAX = 5

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function readRecentSearches(userId: string | undefined, store: Storage | null = storage()): string[] {
  try {
    const raw = store?.getItem(recentSearchesKey(userId))
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed)
      ? parsed.filter((q): q is string => typeof q === 'string' && q.trim() !== '').slice(0, RECENT_SEARCHES_MAX)
      : []
  } catch {
    return []
  }
}

/** Moves a repeated query to the top instead of listing it twice. */
export function addRecentSearch(q: string, userId: string | undefined, store: Storage | null = storage()): string[] {
  const query = q.trim()
  const current = readRecentSearches(userId, store)
  if (!query) return current
  const next = [query, ...current.filter((item) => item !== query)].slice(0, RECENT_SEARCHES_MAX)
  try {
    store?.setItem(recentSearchesKey(userId), JSON.stringify(next))
  } catch {
    // Private mode or full storage: the list lasts for this page only.
  }
  return next
}

export function clearRecentSearches(userId: string | undefined, store: Storage | null = storage()): void {
  try {
    store?.removeItem(recentSearchesKey(userId))
  } catch {
    // Nothing stored, nothing to clear.
  }
}
