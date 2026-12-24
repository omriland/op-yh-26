/** Model calls per user per minute. Each costs well under a tenth of a cent. */
export const PARSES_PER_MINUTE = 20
const WINDOW_MS = 60_000

/**
 * Reasons in smart_search_log that never reached the model. They must not count
 * toward the limit, or a refused user who keeps typing would stay refused.
 */
export const UNCOUNTED_REASONS = ['rate_limited', 'network', 'not_configured'] as const

/** PostgREST `or` filter: rows with no reason, or with a reason that counts. */
export const COUNTED_ROWS = `reason.is.null,reason.not.in.(${UNCOUNTED_REASONS.join(',')})`

/**
 * Takes one of the user's calls for this minute, or returns false when none is left.
 * The log row is written only after the model answers, so calls sent together would all
 * pass the log check; this in-memory count stops them within one function instance.
 */
export function takeParseSlot(recent: Map<string, number[]>, userId: string, now: number): boolean {
  for (const [id, times] of recent) {
    const fresh = times.filter((time) => now - time < WINDOW_MS)
    if (fresh.length > 0) recent.set(id, fresh)
    else recent.delete(id)
  }
  const mine = recent.get(userId) ?? []
  if (mine.length >= PARSES_PER_MINUTE) return false
  recent.set(userId, [...mine, now])
  return true
}

/** Gives back a slot taken at `at` when the call stopped before reaching the model. */
export function returnParseSlot(recent: Map<string, number[]>, userId: string, at: number): void {
  const mine = [...(recent.get(userId) ?? [])]
  const index = mine.indexOf(at)
  if (index < 0) return
  mine.splice(index, 1)
  recent.set(userId, mine)
}
