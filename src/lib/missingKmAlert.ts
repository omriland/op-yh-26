/** Shift-lead / admin alert when multiple events still lack lead-entered ק״מ. */

import { COCKPIT_WINDOW_MS } from './cockpit'
import { responderKmMissing, type KmBearingResponder } from './responderVehicle'
import { supabase } from './supabase'

export const MISSING_KM_ALERT_THRESHOLD = 2

/** sessionStorage — dismisses the popup for this tab until the browser session ends.
 *  The Events-page banner is never silenced by this key. */
export const MISSING_KM_POPUP_DISMISS_KEY = 'yahpaz:missing_km_popup_dismissed'

export function missingKmAlertMessage(eventCount: number): string {
  return `לתשומת ליבך, לא הזנת ק״מ ב-${eventCount} אירועים. יש לעשות זאת בהקדם`
}

export const MISSING_KM_LIST_EMPTY_TITLE = 'אין אירועים שחסר בהם ק״מ'

/** The note while the list shows only the counted events. */
export function missingKmListMessage(eventCount: number): string {
  if (eventCount === 0) return MISSING_KM_LIST_EMPTY_TITLE
  if (eventCount === 1) return 'מוצג אירוע אחד שחסר בו ק״מ, מכל התאריכים.'
  return `מוצגים ${eventCount} אירועים שחסר בהם ק״מ, מכל התאריכים.`
}

export function shouldShowMissingKmAlert(eventCount: number): boolean {
  return eventCount >= MISSING_KM_ALERT_THRESHOLD
}

export function canSeeMissingKmAlert(roles: readonly string[]): boolean {
  return (
    roles.includes('shift_lead') ||
    roles.includes('admin') ||
    roles.includes('super_admin')
  )
}

export function readMissingKmPopupDismissed(
  storage: Pick<Storage, 'getItem'> | null = typeof sessionStorage === 'undefined'
    ? null
    : sessionStorage,
): boolean {
  try {
    return storage?.getItem(MISSING_KM_POPUP_DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

export function writeMissingKmPopupDismissed(
  storage: Pick<Storage, 'setItem'> | null = typeof sessionStorage === 'undefined'
    ? null
    : sessionStorage,
): void {
  try {
    storage?.setItem(MISSING_KM_POPUP_DISMISS_KEY, '1')
  } catch {
    // Private mode / quota — popup may reappear; banner still works.
  }
}

type OpenKmEvent = { id: string; responders: KmBearingResponder[] }

const OPEN_KM_SELECT =
  'id, responders:event_responders!inner(total_km, profile:profiles(vehicles(archived)))'

/** Regular events off the cockpit where at least one volunteer has no KM yet. */
function openKmEvents(select: string) {
  const cockpitStart = new Date(Date.now() - COCKPIT_WINDOW_MS).toISOString()
  return supabase
    .from('events')
    .select(select)
    .neq('origin', 'shift')
    .lt('created_at', cockpitStart)
    .is('responders.total_km', null)
}

/**
 * Ids of the events this viewer leads that still need lead-entered ק״מ, or null when they
 * could not be read. The alert's number is this list's length and its button opens these
 * ids, so the two always match.
 *
 * - Shift events are left out: the shift carries the odometer.
 * - Events still on the cockpit (created within the last 5 hours) are still in progress.
 * - A volunteer without an active vehicle has no KM to report.
 *
 * It runs on every login and every Events-page mount, so the database keeps only events
 * with an open KM row; the vehicle rule then runs on those few.
 */
export async function fetchEventIdsMissingLeadKm(userId: string): Promise<string[] | null> {
  const [asMainLead, asSecondaryLead] = await Promise.all([
    openKmEvents(OPEN_KM_SELECT).eq('shift_lead_id', userId),
    openKmEvents(`${OPEN_KM_SELECT}, sl:event_secondary_leads!inner(user_id)`).eq(
      'sl.user_id',
      userId,
    ),
  ])
  if (asMainLead.error || asSecondaryLead.error) return null
  const events = [...(asMainLead.data ?? []), ...(asSecondaryLead.data ?? [])] as unknown as OpenKmEvent[]
  const owing = events.filter((event) => event.responders.some(responderKmMissing))
  return [...new Set(owing.map((event) => event.id))]
}
