import { mineInboxIsOpen, type ParticipationStatus } from './status'

/**
 * Ledger label for the event's stored kilometers.
 * Distinct from the odometer trip, which reads `ק״מ סה״כ` inside parentheses.
 */
export const DOCUMENTED_EVENT_KM_LABEL = 'סה״כ ק״מ'

export type DocumentedKmRow = {
  /** Lead-entered kilometers. This is the only figure the total uses. */
  total_km: number | null
  /** Logging only. Never added, even when both ends are present. */
  odometer_start?: number | null
  odometer_end?: number | null
}

/**
 * Sum of the lead-entered kilometers already stored on the event.
 *
 * Each assigned responder's `event_responders.total_km` counts, including 0.
 * A null is not entered yet and is left out — it is not treated as zero.
 * Odometer start and end never count. Returns null when nothing is stored,
 * so the row stays off the page.
 */
export function documentedEventKmTotal(rows: readonly DocumentedKmRow[]): number | null {
  let sum = 0
  let any = false
  for (const row of rows) {
    const km = row.total_km
    if (typeof km !== 'number' || !Number.isFinite(km)) continue
    sum += km
    any = true
  }
  return any ? sum : null
}

/**
 * Who sees `סה״כ ק״מ` on the event page.
 *
 * A plain כונן sees it only once their own row is in תועדו: the fill is done
 * and the lead has stored their kilometers. That is the same split as
 * `mineInboxIsOpen`. אחמ״ש and מנהל see it whenever any kilometers are stored.
 * Shift-born events keep the row hidden — the shift holds the odometer, and
 * this page does not show per-event kilometers for them.
 * Per-responder `ק״מ (אחמ״ש)` stays a separate, lead-only row.
 */
export function viewerSeesDocumentedEventKm(input: {
  hasLeadRole: boolean
  origin: 'manual' | 'shift'
  ownParticipation: ParticipationStatus | null
  ownTotalKm: number | null
  total: number | null
}): boolean {
  if (input.origin === 'shift') return false
  if (input.total == null) return false
  if (input.hasLeadRole) return true
  return !mineInboxIsOpen(input.ownParticipation, input.ownTotalKm)
}
