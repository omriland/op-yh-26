import type { EventStatus, ParticipationStatus } from './status'

/** Twelve elapsed hours. Locked once this long has passed. */
export const LOG_EDIT_WINDOW_MS = 12 * 60 * 60 * 1000

/**
 * The first time a report becomes done. A later save, including one after a
 * reopen, does not move it. A draft save does not start it.
 */
export function nextFinalizedAt(input: {
  previousStatus: ParticipationStatus | null
  nextStatus: ParticipationStatus
  finalizedAt: string | null
  now: Date
}): string | null {
  if (input.finalizedAt) return input.finalizedAt
  if (input.nextStatus === 'done' && input.previousStatus !== 'done') {
    return input.now.toISOString()
  }
  return null
}

/**
 * A finished report is editable until 12 hours after its first final save.
 * A done event does not close that window. A cancelled event does.
 * A report that is not finished is not locked by this rule.
 * A finished report with no stored time stays locked.
 */
export function canEditOwnFinalLog(input: {
  participationStatus: ParticipationStatus
  finalizedAt: string | null
  eventStatus: EventStatus | null
  eventCancelled: boolean
  now: Date
}): boolean {
  // A done event does not close the window. Callers still pass eventStatus
  // so a check against it cannot sneak in unnoticed.
  void input.eventStatus
  if (input.participationStatus !== 'done') return true
  if (input.eventCancelled) return false
  if (!input.finalizedAt) return false
  const started = Date.parse(input.finalizedAt)
  if (Number.isNaN(started)) return false
  return input.now.getTime() < started + LOG_EDIT_WINDOW_MS
}
