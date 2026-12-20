import { reopenWindowOpen } from './shiftReopenWindow'

export const CREW_EDIT_LIMIT_DAYS = 30

export const SHIFT_CREW_EDIT_EXPIRED_MESSAGE = 'לא ניתן לערוך משמרת זו היות ובוצעה לפני למעלה מ-30 יום'

const DAY_MS = 24 * 60 * 60 * 1000

const jerusalemDateFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' })

export function jerusalemDateOf(moment: Date): string {
  return jerusalemDateFormatter.format(moment)
}

function addLimitDaysToDate(dateText: string): string {
  const limitMs = new Date(`${dateText}T00:00:00Z`).getTime() + CREW_EDIT_LIMIT_DAYS * DAY_MS
  return new Date(limitMs).toISOString().slice(0, 10)
}

/**
 * True once the crew can no longer edit: 30 days after the end, or after shift_date + 30 days
 * without hours. A reopen by a super admin (crew_reopened_until) keeps the crew in until it ends.
 */
export function crewEditExpired(
  shift: { shift_date: string; ends_at: string | null; crew_reopened_until?: string | null },
  now: Date,
): boolean {
  if (reopenWindowOpen(shift.crew_reopened_until, now)) return false
  if (shift.ends_at) {
    const limitMs = new Date(shift.ends_at).getTime() + CREW_EDIT_LIMIT_DAYS * DAY_MS
    return now.getTime() >= limitMs
  }
  return jerusalemDateOf(now) > addLimitDaysToDate(shift.shift_date)
}
