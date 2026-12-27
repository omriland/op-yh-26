import type { ShiftPhase } from './shiftWindow'
import { cancelledStamp, type EventStatus, type StampDescriptor } from './status'

export const STALE_SAVE_MESSAGE = 'מישהו שמר לפניך — רעננו'
export const COUNT_DECREASE_BLOCKED = 'לא ניתן להקטין — קיימים אירועים שמולאו'
export const SHIFT_BORN_CHIP = 'ממשמרת'
/** Shown in brackets next to the event type on list cards/tables. */
export const SHIFT_BORN_TYPE_MARK = '(משמרת)'
export const NO_POLICE_EVENT_ID = 'ללא מספר'
/** Raised by save_shift_born_event_fill; also shown up front on the read-only report. */
export const SHIFT_BORN_TOO_EARLY = 'ניתן לתעד החל מתאריך המשמרת.'
export const SHIFT_BORN_DONE_LOCKED = 'התיעוד כבר הושלם. רק אחמ״ש יכול לערוך.'
/** Raised by save_shift_born_event_fill when a cancelled event gets treated vehicles or is reopened. */
export const SHIFT_BORN_CANCELLED_LOCKED = 'האירוע סומן כבוטל, ולכן אי אפשר להוסיף בו רכבים שטופלו או לפתוח אותו מחדש.'

export type EventOrigin = 'manual' | 'shift'

export function eventTypeName(name: string, origin?: EventOrigin): string {
  return origin === 'shift' ? `${name} ${SHIFT_BORN_TYPE_MARK}` : name
}

export type ShiftBornEventSnapshot = {
  status: EventStatus
  police_event_id: string | null
  treatment_detail: string | null
  treatment_notes: string | null
  road_id?: string | null
  location?: string | null
  on_site_patrol?: string | null
  emergency_means?: boolean
  treated_count: number
  is_cancelled?: boolean | null
}

function blank(value: string | null | undefined): boolean {
  return !value || value.trim() === ''
}

export function isShiftBornEventEmpty(event: ShiftBornEventSnapshot): boolean {
  return (
    blank(event.police_event_id) &&
    blank(event.treatment_detail) &&
    blank(event.treatment_notes) &&
    blank(event.road_id) &&
    blank(event.location) &&
    blank(event.on_site_patrol) &&
    !event.emergency_means &&
    event.treated_count <= 0
  )
}

/**
 * Shift-born documentation stamp.
 * Missing פירוט הטיפול always stays pending — never סיימת לתעד / הושלם.
 * A cancelled event needs no report, so it is plain בוטל.
 */
export function shiftBornFillStamp(event: ShiftBornEventSnapshot): StampDescriptor {
  if (event.is_cancelled) return cancelledStamp()
  if (blank(event.treatment_detail)) {
    return { label: 'ממתין לתיעוד', tone: 'pending' }
  }
  if (event.status === 'done') return { label: 'הושלם', tone: 'done' }
  if (isShiftBornEventEmpty(event)) return { label: 'ממתין לתיעוד', tone: 'draft' }
  return { label: 'טיוטה נשמרה', tone: 'draft' }
}

/**
 * Mine inbox: shift-born stays pending until פירוט הטיפול is filled and status is done.
 * A cancelled event is closed: it needs no report.
 */
export function mineShiftBornIsOpen(event: {
  status: EventStatus
  treatment_detail: string | null | undefined
  is_cancelled?: boolean | null
}): boolean {
  if (event.is_cancelled) return false
  if (blank(event.treatment_detail)) return true
  return event.status !== 'done'
}

/** Inbox CTA. One shared report for the crew, so never "שלי". */
export function shiftBornFillCtaLabel(event: ShiftBornEventSnapshot): string | null {
  if (!mineShiftBornIsOpen(event)) return null
  return isShiftBornEventEmpty(event) ? 'השלמת התיעוד' : 'המשך התיעוד'
}

/**
 * Crew may document a shift-born event from the shift date on. The save RPC checks
 * the shift's date, so read that before the event's own copy of it.
 */
export function shiftBornBeforeShiftDate(
  event: {
    origin?: string | null
    event_date: string
    shift?: { shift_date: string } | null
  },
  today: string,
): boolean {
  if (event.origin !== 'shift') return false
  return (event.shift?.shift_date ?? event.event_date) > today
}

/**
 * Who gets the shared report as an editor. A lead or admin always. On a shift with
 * hours, crew edit (a done event too) from 30 minutes before the shift starts until
 * 30 days after it ends (the new-event window), and see it read-only before and
 * after. On a shift without hours (phase omitted or 'legacy') crew edit from the shift date until the report is complete,
 * and only until 30 days after the shift date.
 */
export function shiftBornFillAccess(input: {
  canManage: boolean
  onCrew: boolean
  beforeShiftDate: boolean
  done: boolean
  phase?: ShiftPhase
  crewEditExpired: boolean
  /** The shift's new-event window is open now: crew may fill in the 30 minutes before the start. */
  eventWindowOpen?: boolean
  /** A super admin reopened the shift for the crew and the window is still open. */
  reopenWindowOpen?: boolean
}): { readOnly: boolean; note: string | null } {
  if (input.canManage) return { readOnly: false, note: null }
  if (!input.onCrew) return { readOnly: true, note: null }
  if (input.phase && input.phase !== 'legacy') {
    const tooEarly = input.phase === 'planned' && !input.eventWindowOpen
    return { readOnly: tooEarly || input.crewEditExpired, note: null }
  }
  if (input.crewEditExpired) return { readOnly: true, note: null }
  if (input.done && !input.reopenWindowOpen) return { readOnly: true, note: null }
  if (input.beforeShiftDate) return { readOnly: true, note: SHIFT_BORN_TOO_EARLY }
  return { readOnly: false, note: null }
}

/** The 'פתיחה מחדש' action: a done event on a shift with hours (or any shift during a super admin's reopen), for a lead or admin, or crew until 30 days after the shift ends. */
export function canReopenShiftBornEvent(input: {
  canManage: boolean
  onCrew: boolean
  phase: ShiftPhase
  done: boolean
  crewEditExpired: boolean
  /** The shift's new-event window is open now: crew may reopen in the 30 minutes before the start. */
  eventWindowOpen?: boolean
  /** A cancelled event stays cancelled: the database refuses to reopen it. */
  cancelled?: boolean
  /** A super admin reopened the shift: a shift without hours then allows it too. */
  reopenWindowOpen?: boolean
}): boolean {
  if (!input.done || input.cancelled) return false
  if (input.phase === 'legacy' && !input.reopenWindowOpen) return false
  if (input.canManage) return true
  const tooEarly = input.phase === 'planned' && !input.eventWindowOpen
  return input.onCrew && !tooEarly && !input.crewEditExpired
}

/**
 * Whether the media section may be written to. A shift with hours follows the event
 * window (it opens 30 minutes before the start, which can be the day before the shift
 * date); a shift without hours keeps the shift-date rule. None of these stop a מנהל or
 * מנהל־על (managerMayWrite, from managerMayWriteShiftMedia).
 */
export function shiftBornMediaWritable(input: {
  managerMayWrite: boolean
  assigned: boolean
  cancelled: boolean
  canManage: boolean
  crewEditExpired: boolean
  hasHours: boolean
  eventWindowOpen: boolean
  beforeShiftDate: boolean
}): boolean {
  if (input.managerMayWrite) return true
  if (!input.assigned || input.cancelled) return false
  const tooEarly = input.hasHours ? !input.eventWindowOpen : input.beforeShiftDate
  return !tooEarly && (input.canManage || !input.crewEditExpired)
}

export function lastSavedByLabel(name: string | null | undefined): string | null {
  const trimmed = name?.trim()
  if (!trimmed) return null
  return `נשמר ע״י ${trimmed}`
}

export function policeEventLabel(policeEventId: string | null | undefined): string {
  const trimmed = policeEventId?.trim()
  return trimmed ? trimmed : NO_POLICE_EVENT_ID
}

/** Shift-born events have no meaningful אחמ״ש — the crew shares the fill. */
export function eventLeadDisplayName(
  origin: EventOrigin,
  name: string | null | undefined,
): string | null {
  if (origin === 'shift') return null
  const trimmed = name?.trim()
  return trimmed ? trimmed : null
}
