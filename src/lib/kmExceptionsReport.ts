import { fetchAllPages } from './fetchAllPages'
import { supabase } from './supabase'
import { RESPONDER_FREEZE_FIELDS, withResponderFreeze } from './responderFreezeSchema'
import type { ParticipationStatus } from './status'

export const KM_EXCEPTION_THRESHOLD = 80

export type KmExceptionResponderSource = {
  status: ParticipationStatus
  total_km: number | null
  /** Per-participation freeze. Absent on legacy projections — fall back to the event. */
  frozen_over_60km?: boolean
  frozen_suspicious_duplicate?: boolean
  profile: { full_name: string; callsign: string } | null
}

export type KmExceptionEventSource = {
  id: string
  event_date: string
  is_cancelled: boolean
  police_event_id: string | null
  location: string | null
  frozen_over_60km?: boolean
  frozen_suspicious_duplicate?: boolean
  event_type: { name: string } | null
  road: { name: string } | null
  shift_lead: { full_name: string; callsign: string } | null
  responders: KmExceptionResponderSource[]
}

export type KmExceptionRow = {
  event_id: string
  event_date: string
  is_cancelled: boolean
  police_event_id: string | null
  location: string | null
  event_type_name: string | null
  road_name: string | null
  shift_lead_name: string | null
  shift_lead_callsign: string | null
  responder_name: string | null
  responder_callsign: string | null
  total_km: number
  frozen_over_60km: boolean
  frozen_suspicious_duplicate: boolean
}

/** Flatten events → exceptional responder rows; sort date desc, then km desc. */
export function buildKmExceptionRows(
  events: KmExceptionEventSource[],
  range?: { from: string; to: string },
): KmExceptionRow[] {
  const rows: KmExceptionRow[] = []

  for (const event of events) {
    if (range && (event.event_date < range.from || event.event_date > range.to)) continue
    for (const responder of event.responders) {
      // Lead-entered km only (`event_responders.total_km`). Participation
      // status does not matter — odometer fields are never used here.
      if (responder.total_km == null || responder.total_km < KM_EXCEPTION_THRESHOLD) continue

      // Approval is per responder, so an approved volunteer drops off the list
      // even while a teammate on the same event is still pending. Missing flag
      // keeps legacy fixtures on the list.
      const frozenOverKm = responder.frozen_over_60km ?? event.frozen_over_60km
      if (frozenOverKm === false) continue
      const frozenDuplicate =
        responder.frozen_suspicious_duplicate ?? event.frozen_suspicious_duplicate

      rows.push({
        event_id: event.id,
        event_date: event.event_date,
        is_cancelled: event.is_cancelled,
        police_event_id: event.police_event_id,
        location: event.location,
        event_type_name: event.event_type?.name ?? null,
        road_name: event.road?.name ?? null,
        shift_lead_name: event.shift_lead?.full_name ?? null,
        shift_lead_callsign: event.shift_lead?.callsign ?? null,
        responder_name: responder.profile?.full_name ?? null,
        responder_callsign: responder.profile?.callsign ?? null,
        total_km: responder.total_km,
        frozen_over_60km: Boolean(frozenOverKm),
        frozen_suspicious_duplicate: Boolean(frozenDuplicate),
      })
    }
  }

  rows.sort((a, b) => {
    const byDate = b.event_date.localeCompare(a.event_date)
    if (byDate !== 0) return byDate
    return b.total_km - a.total_km
  })

  return rows
}

const KM_EXCEPTION_SELECT = `
  id,
  event_date,
  is_cancelled,
  police_event_id,
  location,
  frozen_over_60km,
  frozen_suspicious_duplicate,
  event_type:event_types(name),
  road:roads(name),
  shift_lead:profiles!events_shift_lead_id_fkey(full_name, callsign),
  responders:event_responders!inner(
    status,
    total_km,
    ${RESPONDER_FREEZE_FIELDS}
    profile:profiles(full_name, callsign)
  )
`

export async function fetchKmExceptionRows(from?: string, to?: string): Promise<KmExceptionRow[]> {
  let query = supabase
    .from('events')
    .select(await withResponderFreeze(KM_EXCEPTION_SELECT))
    .gte('responders.total_km', KM_EXCEPTION_THRESHOLD)
    .order('event_date', { ascending: false })
    .order('id')

  if (from) query = query.gte('event_date', from)
  if (to) query = query.lte('event_date', to)

  const events = await fetchAllPages((first, last) => query.range(first, last))
  return buildKmExceptionRows(
    events as unknown as KmExceptionEventSource[],
    from && to ? { from, to } : undefined,
  )
}
