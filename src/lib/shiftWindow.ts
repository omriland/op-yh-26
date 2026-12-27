import { reopenWindowOpen } from './shiftReopenWindow'

export type ShiftPhase = 'legacy' | 'planned' | 'active' | 'finishing' | 'closed'

export const CREW_GRACE_HOURS = 48

export const SHIFT_EVENT_OPENS_BEFORE_MINUTES = 30
export const SHIFT_EVENT_CLOSES_AFTER_DAYS = 30

const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

export type TimeRange = { start: Date; end: Date }

export function shiftWindowPhase(
  shift: { starts_at: string | null; ends_at: string | null },
  now: Date,
): ShiftPhase {
  if (!shift.starts_at || !shift.ends_at) return 'legacy'
  const startMs = new Date(shift.starts_at).getTime()
  const endMs = new Date(shift.ends_at).getTime()
  const nowMs = now.getTime()
  if (nowMs < startMs) return 'planned'
  if (nowMs < endMs) return 'active'
  if (nowMs < endMs + CREW_GRACE_HOURS * HOUR_MS) return 'finishing'
  return 'closed'
}

/**
 * Whether the crew window of a shift with hours is open. 'legacy' shifts have no
 * window and keep the old date rules, so they answer false here and must not be
 * made read-only because of it.
 */
export function crewCanEdit(phase: ShiftPhase): boolean {
  return phase === 'active' || phase === 'finishing'
}

export function rangesOverlap(a: TimeRange, b: TimeRange): boolean {
  return a.start < b.end && b.start < a.end
}

/**
 * Whether a new event may be opened inside the shift: from 30 minutes before it
 * starts until 30 days after it ends (start inclusive, end exclusive), or until a
 * super admin's reopen ends, whichever is later. A shift without hours never opens.
 */
export function isShiftEventWindowOpen(
  shift: { starts_at: string | null; ends_at: string | null; crew_reopened_until?: string | null },
  now: Date,
): boolean {
  if (!shift.starts_at || !shift.ends_at) return false
  const opensMs = new Date(shift.starts_at).getTime() - SHIFT_EVENT_OPENS_BEFORE_MINUTES * MINUTE_MS
  const closesMs = new Date(shift.ends_at).getTime() + SHIFT_EVENT_CLOSES_AFTER_DAYS * DAY_MS
  const nowMs = now.getTime()
  if (opensMs > nowMs) return false
  return nowMs < closesMs || reopenWindowOpen(shift.crew_reopened_until, now)
}

/**
 * The same window for one viewer. A מנהל or מנהל־על (managesEveryShift) is not stopped by its
 * end, only by its start and by a shift without hours, as in the database.
 */
export function isShiftEventWindowOpenFor(
  viewer: { managesEveryShift: boolean },
  shift: { starts_at: string | null; ends_at: string | null; crew_reopened_until?: string | null },
  now: Date,
): boolean {
  if (!viewer.managesEveryShift) return isShiftEventWindowOpen(shift, now)
  if (!shift.starts_at || !shift.ends_at) return false
  const opensMs = new Date(shift.starts_at).getTime() - SHIFT_EVENT_OPENS_BEFORE_MINUTES * MINUTE_MS
  return opensMs <= now.getTime()
}

export function canCreateShiftEvent(input: {
  canManage: boolean
  managesEveryShift: boolean
  viewerAssigned: boolean
  shift: { starts_at: string | null; ends_at: string | null; crew_reopened_until?: string | null }
  now: Date
}): boolean {
  const mayCreate = input.canManage || input.managesEveryShift || input.viewerAssigned
  return mayCreate && isShiftEventWindowOpenFor(input, input.shift, input.now)
}
