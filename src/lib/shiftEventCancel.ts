import { CANCELLED_TREATED_BLOCK } from './eventForm'
import { shiftBornFillStamp, type ShiftBornEventSnapshot } from './shiftBornEvents'
import type { StampDescriptor } from './status'
import { supabase } from './supabase'

type CancellableShiftEvent = {
  is_cancelled?: boolean | null
  treated: { quantity?: number }[]
}

export type CancelShiftEventResult = { ok: true } | { ok: false; error: string }

const WINDOW_CLOSED_MESSAGE = 'חלון התיעוד של המשמרת נסגר, ולכן אי אפשר לסמן את האירוע כבוטל.'
const NOT_FOUND_MESSAGE = 'האירוע לא נמצא. רעננו את הדף ונסו שוב.'
const NOT_SIGNED_IN_MESSAGE = 'צריך להתחבר מחדש כדי לסמן את האירוע כבוטל.'
const GENERIC_MESSAGE = 'לא הצלחנו לסמן את האירוע כבוטל. נסו שוב.'

function treatedQuantityTotal(treated: { quantity?: number }[]): number {
  return treated.reduce((sum, row) => sum + (row.quantity ?? 0), 0)
}

/**
 * Whether the "mark cancelled" control shows. windowOpen is the shift's event
 * window (isShiftEventWindowOpen); the database refuses outside it.
 */
export function canCancelShiftEvent(event: CancellableShiftEvent, windowOpen: boolean): boolean {
  if (!windowOpen) return false
  if (event.is_cancelled) return false
  return treatedQuantityTotal(event.treated) === 0
}

export type ShiftEventCancelControl = 'hidden' | 'enabled' | 'blocked_treated'

/** Short form of CANCELLED_TREATED_BLOCK, shown next to the disabled button. */
export const CANCEL_BLOCKED_TREATED_REASON = 'לא ניתן לבטל אירוע שטופלו בו רכבים'

/**
 * How the "mark cancelled" control looks: hidden (cancelled or window closed),
 * enabled, or shown disabled because treated vehicles are the only blocker.
 */
export function shiftEventCancelControl(
  event: CancellableShiftEvent,
  windowOpen: boolean,
): ShiftEventCancelControl {
  if (!windowOpen || event.is_cancelled) return 'hidden'
  return treatedQuantityTotal(event.treated) === 0 ? 'enabled' : 'blocked_treated'
}

/** Stamp for a shift-born event in the shift lists: בוטל once cancelled, else the fill stamp. */
export function shiftEventListStamp(
  snapshot: ShiftBornEventSnapshot,
  isCancelled: boolean | null | undefined,
): StampDescriptor {
  return shiftBornFillStamp({ ...snapshot, is_cancelled: isCancelled })
}

export function shiftEventCancelErrorMessage(rawMessage: string): string {
  if (rawMessage.includes('treated_vehicles_exist')) return CANCELLED_TREATED_BLOCK
  if (rawMessage.includes('shift_window_closed')) return WINDOW_CLOSED_MESSAGE
  if (rawMessage.includes('event_not_found')) return NOT_FOUND_MESSAGE
  if (rawMessage.includes('not_authenticated')) return NOT_SIGNED_IN_MESSAGE
  return GENERIC_MESSAGE
}

export async function cancelShiftEvent(eventId: string): Promise<CancelShiftEventResult> {
  try {
    const { error } = await supabase.rpc('cancel_shift_event', { p_event_id: eventId })
    if (error) return { ok: false, error: shiftEventCancelErrorMessage(error.message) }
    return { ok: true }
  } catch {
    return { ok: false, error: GENERIC_MESSAGE }
  }
}
