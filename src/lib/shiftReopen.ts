import type { AppRole } from './auth'
import { formatDateTime } from './format'
import { managesEveryShift } from './managerShiftAccess'
import type { ShiftStatus } from './status'
import { reopenWindowOpen } from './shiftReopenWindow'
import { supabase } from './supabase'

export { reopenWindowOpen }

export const SHIFT_REOPEN_BUTTON = 'פתיחת המשמרת לתיעוד'
export const SHIFT_REOPEN_TITLE = 'פתיחת המשמרת לתיעוד'
export const SHIFT_REOPEN_BODY =
  'המתנדבים במשמרת יוכלו לתעד שוב, לערוך ולפתוח מחדש אירועים עד סוף התקופה. שום נתון שנשמר לא נמחק.'
export const SHIFT_REOPEN_CONFIRM = 'פתיחה לתיעוד'
export const SHIFT_REOPEN_DONE = 'המשמרת נפתחה לתיעוד'
export const SHIFT_REOPEN_CLOSE_BUTTON = 'סגירת התיעוד עכשיו'
export const SHIFT_REOPEN_CLOSE_DONE = 'התיעוד נסגר'
export const SHIFT_REOPEN_FAILED = 'פתיחת המשמרת נכשלה. בדקו את החיבור ונסו שוב.'
export const SHIFT_REOPEN_CLOSE_FAILED = 'סגירת התיעוד נכשלה. בדקו את החיבור ונסו שוב.'
export const SHIFT_REOPEN_EVENTS_HEADING = 'אירועים לפתיחה מחדש'
export const SHIFT_REOPEN_EVENTS_HINT =
  'אירוע שסומן יחזור לטיוטה וייראה למתנדבים כפתוח. אירוע שלא סומן נשאר כפי שהוא.'
export const SHIFT_REOPEN_CANCELLED_NOTE = 'בוטל, אי אפשר לפתוח'
export const SHIFT_REOPEN_DAYS_LABEL = 'מספר ימים'

export const SHIFT_REOPEN_DEFAULT_DAYS = 7
export const SHIFT_REOPEN_MIN_DAYS = 1
export const SHIFT_REOPEN_MAX_DAYS = 30

/** `המשמרת נפתחה לתיעוד עד 27.12.2026, 14:30` */
export function shiftReopenLine(reopenedUntil: string): string {
  return `המשמרת נפתחה לתיעוד עד ${formatDateTime(reopenedUntil)}`
}

/**
 * For a מנהל and a מנהל־על, on a shift the crew can no longer fill: its stamp is נסגרה
 * (finished), or the crew's 30 days have passed, filled or not. While a window is still open
 * the button stays, so a second press can change the days: reopening an event moves the stamp
 * off נסגרה, and the database accepts that second press.
 */
export function canOfferShiftReopen(input: {
  roles: readonly AppRole[]
  logStatus: ShiftStatus
  windowOpen: boolean
  crewDaysPassed: boolean
}): boolean {
  if (!managesEveryShift(input.roles)) return false
  return input.logStatus === 'closed' || input.windowOpen || input.crewDaysPassed
}

/** Ending a window early is offered to a מנהל and a מנהל־על while it is open. */
export function canEndShiftReopen(
  roles: readonly AppRole[],
  reopenedUntil: string | null | undefined,
  now: Date,
): boolean {
  return managesEveryShift(roles) && reopenWindowOpen(reopenedUntil, now)
}

export function validReopenDays(days: number): boolean {
  return (
    Number.isInteger(days) && days >= SHIFT_REOPEN_MIN_DAYS && days <= SHIFT_REOPEN_MAX_DAYS
  )
}

export type ReopenableShiftEvent = {
  id: string
  status: string
  is_cancelled?: boolean | null
  event_type?: { name: string } | null
  police_event_id?: string | null
}

export type ReopenDialogEvent = {
  id: string
  label: string
  /** A done event can be ticked; a cancelled one is listed and cannot. */
  selectable: boolean
  note: string | null
}

function reopenEventLabel(event: ReopenableShiftEvent): string {
  const name = event.event_type?.name?.trim() || 'אירוע'
  const number = event.police_event_id?.trim()
  return number ? `${name} · ${number}` : name
}

/**
 * Done events of the shift, for the tick list. Events that are not done have nothing to
 * reopen and are left out; a cancelled one is shown greyed because the database refuses it.
 */
export function reopenDialogEvents(events: readonly ReopenableShiftEvent[]): ReopenDialogEvent[] {
  return events
    .filter((event) => event.status === 'done')
    .map((event) =>
      event.is_cancelled
        ? { id: event.id, label: reopenEventLabel(event), selectable: false, note: SHIFT_REOPEN_CANCELLED_NOTE }
        : { id: event.id, label: reopenEventLabel(event), selectable: true, note: null },
    )
}

/** Tells the manager that the events the crew never finished open by themselves. */
export function unfinishedEventsNote(events: readonly ReopenableShiftEvent[]): string | null {
  const count = events.filter((event) => event.status !== 'done' && !event.is_cancelled).length
  if (count === 0) return null
  if (count === 1) return 'אירוע אחד שעוד לא הושלם ייפתח למתנדבים למילוי.'
  return `${count} אירועים שעוד לא הושלמו ייפתחו למתנדבים למילוי.`
}

/** Only ticked events that are still selectable are sent. */
export function chosenReopenEventIds(
  events: readonly ReopenDialogEvent[],
  ticked: ReadonlySet<string>,
): string[] {
  return events.filter((event) => event.selectable && ticked.has(event.id)).map((event) => event.id)
}

export function shiftReopenError(message: string | undefined, fallback: string): string {
  if (!message) return fallback
  if (message.includes('אין הרשאה')) return 'אין לך הרשאה לפעולה זו.'
  if (/[\u0590-\u05FF]/.test(message)) return message
  return fallback
}

export async function reopenShiftForCrew(input: {
  shiftId: string
  days: number
  eventIds: readonly string[]
}): Promise<{ ok: true; until: string } | { ok: false; error: string }> {
  if (!validReopenDays(input.days)) return { ok: false, error: SHIFT_REOPEN_FAILED }
  const { data, error } = await supabase.rpc('reopen_shift_for_crew', {
    p_shift_id: input.shiftId,
    p_days: input.days,
    p_event_ids: [...input.eventIds],
  })
  if (error) return { ok: false, error: shiftReopenError(error.message, SHIFT_REOPEN_FAILED) }
  return { ok: true, until: data as string }
}

export async function closeShiftReopen(
  shiftId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await supabase.rpc('close_shift_reopen', { p_shift_id: shiftId })
  if (error) return { ok: false, error: shiftReopenError(error.message, SHIFT_REOPEN_CLOSE_FAILED) }
  return { ok: true }
}

/**
 * The reopen window of one shift. Read on its own, never added to the big selects: the site
 * can go live a few minutes before the column exists, and a missing column must read as
 * "never reopened", not break the shift screens.
 */
export async function fetchShiftReopenedUntil(
  shiftId: string | null | undefined,
): Promise<string | null> {
  if (!shiftId) return null
  const { data, error } = await supabase
    .from('shifts')
    .select('crew_reopened_until')
    .eq('id', shiftId)
    .maybeSingle()
  if (error || !data) return null
  return (data as { crew_reopened_until?: string | null }).crew_reopened_until ?? null
}
