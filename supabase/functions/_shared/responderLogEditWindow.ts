export const LOG_EDIT_WINDOW_MS = 12 * 60 * 60 * 1000

export const WINDOW_CLOSED_ERROR = "פג זמן העריכה. רק אחמ״ש יכול לערוך."

/** A finished report stays editable until 12 hours after its first final save. */
export function finishedLogStillEditable(input: {
  status: string
  finalizedAt: string | null
  eventCancelled: boolean
  now?: Date
}): boolean {
  if (input.status !== "done" || input.eventCancelled || !input.finalizedAt) return false
  const started = Date.parse(input.finalizedAt)
  if (Number.isNaN(started)) return false
  const now = input.now ?? new Date()
  return now.getTime() < started + LOG_EDIT_WINDOW_MS
}
