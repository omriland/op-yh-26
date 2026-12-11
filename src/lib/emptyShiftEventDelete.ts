/**
 * Who may delete one empty event that belongs to a live shift.
 * Mirrors public.delete_empty_shift_event. The database is what actually deletes.
 */

export const EMPTY_SHIFT_EVENT_NO_PERMISSION = 'אין הרשאה'
export const EMPTY_SHIFT_EVENT_NOT_LIVE = 'המשמרת אינה משמרת חיה.'
export const EMPTY_SHIFT_EVENT_OTHER_LEAD = 'אין הרשאה למחוק אירוע שנוצר על ידי אחמ״ש אחר.'
export const EMPTY_SHIFT_EVENT_COMPLETED = 'לא ניתן למחוק אירוע שהושלם.'
export const EMPTY_SHIFT_EVENT_NOT_EMPTY = 'ניתן למחוק רק אירוע שעדיין לא הוזנו בו נתונים.'
export const EMPTY_SHIFT_EVENT_NOT_STARTED = 'המשמרת עוד לא התחילה.'
export const EMPTY_SHIFT_EVENT_WINDOW_CLOSED = 'חלון התיעוד של המשמרת נסגר.'

export type EmptyShiftEventDeleteInput = {
  signedIn: boolean
  eventFound: boolean
  origin: 'shift' | 'manual'
  shiftFound: boolean
  /** shifts.starts_at is set. A shift without hours is not a live shift. */
  liveShift: boolean
  admin: boolean
  superAdmin: boolean
  /** The caller holds shift_manager (has_shift_manager_powers without being admin). */
  shiftManager: boolean
  shiftLead: boolean
  /** A row in shift_responders for this caller and this shift. */
  assignedToShift: boolean
  /** shifts.shift_lead_id is this caller. */
  ownsShift: boolean
  /** Ignored for an admin, a super admin, or any shift lead. */
  window: 'open' | 'not_started' | 'closed'
  done: boolean
  /** shift_born_event_is_empty. Filled fields, plates and photos are not empty. */
  empty: boolean
}

function unrestricted(input: EmptyShiftEventDeleteInput): boolean {
  return input.admin || input.superAdmin || input.shiftLead
}

/**
 * The Hebrew sentence the server raises, or null when the delete is allowed.
 * A shift lead who is on the crew may delete an empty event even when they
 * are not that shift's lead. A filled event stays refused for everyone.
 */
export function emptyShiftEventDeleteError(input: EmptyShiftEventDeleteInput): string | null {
  if (!input.signedIn || !input.eventFound) return EMPTY_SHIFT_EVENT_NO_PERMISSION
  if (input.origin !== 'shift' || !input.shiftFound || !input.liveShift) {
    return EMPTY_SHIFT_EVENT_NOT_LIVE
  }

  if (!unrestricted(input)) {
    if (!input.assignedToShift) return EMPTY_SHIFT_EVENT_NO_PERMISSION
    if (input.window === 'not_started') return EMPTY_SHIFT_EVENT_NOT_STARTED
    if (input.window === 'closed') return EMPTY_SHIFT_EVENT_WINDOW_CLOSED
  }

  const otherLeadBlocked =
    input.shiftLead &&
    !input.admin &&
    !input.superAdmin &&
    !input.shiftManager &&
    !input.ownsShift &&
    !input.assignedToShift
  if (otherLeadBlocked) return EMPTY_SHIFT_EVENT_OTHER_LEAD

  if (input.done && !unrestricted(input)) return EMPTY_SHIFT_EVENT_COMPLETED
  if (!input.empty) return EMPTY_SHIFT_EVENT_NOT_EMPTY
  return null
}
