import type { AppRole } from './auth'
import type { ShiftBornEventSnapshot } from './shiftBornEvents'
import { isEventLogStarted } from './shiftLogStatus'

export const SHIFT_DELETE_BLOCKED_REASON = 'לא ניתן למחוק: כבר תועדו נתונים במשמרת'

export type ShiftDeleteAccess =
  | { kind: 'allowed' }
  | { kind: 'blocked'; reason: string }
  | { kind: 'hidden' }

type ShiftCreatorFields = {
  created_by: string | null
  shift_lead_id: string | null
}

/** What the page can see of the shift's log. The server runs the full check on delete. */
type ShiftActivity = {
  odometerStart: number | null
  odometerEnd: number | null
  shiftBornEvents: readonly ShiftBornEventSnapshot[]
  manualLinkedEventCount: number
}

const SHIFT_DELETE_FAILED_MESSAGE = 'מחיקת המשמרת נכשלה. נסו שוב.'
const HEBREW_LETTER = /[\u0590-\u05FF]/

/** The server's refusals are Hebrew sentences. Anything else is technical text, never shown. */
export function shiftDeleteErrorMessage(serverMessage: string | null | undefined): string {
  if (serverMessage && HEBREW_LETTER.test(serverMessage)) return serverMessage
  return SHIFT_DELETE_FAILED_MESSAGE
}

/** Old shifts have no created_by: their shift lead counts as the creator. */
export function isShiftCreator(shift: ShiftCreatorFields, viewerId: string | null): boolean {
  if (viewerId == null) return false
  return (shift.created_by ?? shift.shift_lead_id) === viewerId
}

export function hasResponderLoggedOnShift(activity: ShiftActivity): boolean {
  if (activity.odometerStart != null || activity.odometerEnd != null) return true
  if (activity.manualLinkedEventCount > 0) return true
  return activity.shiftBornEvents.some(isEventLogStarted)
}

export function getShiftDeleteAccess(input: {
  viewer: { id: string | null; role: AppRole | null }
  shift: ShiftCreatorFields
  activity: ShiftActivity
}): ShiftDeleteAccess {
  const { viewer, shift, activity } = input
  if (viewer.role === 'admin') return { kind: 'allowed' }
  if (viewer.role !== 'shift_lead') return { kind: 'hidden' }
  if (!isShiftCreator(shift, viewer.id)) return { kind: 'hidden' }
  if (hasResponderLoggedOnShift(activity)) {
    return { kind: 'blocked', reason: SHIFT_DELETE_BLOCKED_REASON }
  }
  return { kind: 'allowed' }
}
