import { fetchAllPages } from './fetchAllPages'
import { odometerUnitOf, tripKm } from './odometerUnit'
import type { ParticipationStatus } from './status'
import { supabase } from './supabase'

export type KmDiscrepancyResponderSource = {
  id: string
  responder_id: string
  status: ParticipationStatus
  total_km: number | null
  odometer_start: number | null
  odometer_end: number | null
  /** Unit of the two readings. Missing means km. */
  odometer_unit?: string | null
  profile: { full_name: string; callsign: string } | null
}

export type KmDiscrepancyEventSource = {
  id: string
  event_date: string
  is_cancelled: boolean
  police_event_id: string | null
  location: string | null
  frozen_over_60km?: boolean
  frozen_suspicious_duplicate?: boolean
  road: { name: string } | null
  shift_lead: { full_name: string; callsign: string } | null
  responders: KmDiscrepancyResponderSource[]
}

export type KmDiscrepancyRow = {
  id: string
  assignment_id: string
  event_id: string
  event_date: string
  is_cancelled: boolean
  police_event_id: string | null
  location: string | null
  road_name: string | null
  responder_name: string | null
  responder_callsign: string | null
  shift_lead_name: string | null
  shift_lead_callsign: string | null
  lead_km: number
  responder_km: number
  diff: number
  frozen_over_60km: boolean
  frozen_suspicious_duplicate: boolean
}

export type LeadKmReplacement =
  | { status: 'replace'; totalKm: number }
  | { status: 'already_aligned' }
  | { status: 'invalid' }

/** The volunteer's odometer trip, always in km. */
export function responderKm(
  start: number | null,
  end: number | null,
  odometerUnit?: string | null,
): number | null {
  return tripKm(start, end, odometerUnitOf(odometerUnit))
}

export function policeEventLabel(policeEventId: string | null, isCancelled: boolean): string {
  if (isCancelled) return policeEventId ? `בוטל · ${policeEventId}` : 'בוטל'
  return policeEventId || '—'
}

function responderSortKey(row: KmDiscrepancyRow): string {
  return [row.responder_name ?? '', row.responder_callsign ?? ''].join(' ')
}

export function resolveLeadKmReplacement(input: {
  total_km: number | null
  odometer_start: number | null
  odometer_end: number | null
  odometer_unit?: string | null
}): LeadKmReplacement {
  const next = responderKm(input.odometer_start, input.odometer_end, input.odometer_unit)
  if (input.total_km == null || next == null) return { status: 'invalid' }
  if (next === input.total_km) return { status: 'already_aligned' }
  return { status: 'replace', totalKm: next }
}

export function buildKmDiscrepancyRows(
  events: KmDiscrepancyEventSource[],
  range: { from: string; to: string },
  hiddenEventIds: ReadonlySet<string> = new Set(),
): KmDiscrepancyRow[] {
  const rows: KmDiscrepancyRow[] = []

  for (const event of events) {
    if (hiddenEventIds.has(event.id)) continue
    if (event.event_date < range.from || event.event_date > range.to) continue
    for (const responder of event.responders) {
      if (responder.status !== 'done') continue
      if (responder.total_km == null) continue
      const volunteerKm = responderKm(
        responder.odometer_start,
        responder.odometer_end,
        responder.odometer_unit,
      )
      if (volunteerKm == null || volunteerKm === responder.total_km) continue
      if (resolveSmallKmGap(responder.total_km, volunteerKm) !== 'leave_for_admin') continue
      rows.push({
        id: `${event.id}:${responder.id}`,
        assignment_id: responder.id,
        event_id: event.id,
        event_date: event.event_date,
        is_cancelled: event.is_cancelled,
        police_event_id: event.police_event_id,
        location: event.location,
        road_name: event.road?.name ?? null,
        responder_name: responder.profile?.full_name ?? null,
        responder_callsign: responder.profile?.callsign ?? null,
        shift_lead_name: event.shift_lead?.full_name ?? null,
        shift_lead_callsign: event.shift_lead?.callsign ?? null,
        lead_km: responder.total_km,
        responder_km: volunteerKm,
        diff: volunteerKm - responder.total_km,
        frozen_over_60km: Boolean(event.frozen_over_60km),
        frozen_suspicious_duplicate: Boolean(event.frozen_suspicious_duplicate),
      })
    }
  }

  rows.sort((a, b) => {
    const byDate = b.event_date.localeCompare(a.event_date)
    if (byDate !== 0) return byDate
    const byAbs = Math.abs(b.diff) - Math.abs(a.diff)
    if (byAbs !== 0) return byAbs
    return responderSortKey(a).localeCompare(responderSortKey(b), 'he')
  })

  return rows
}

const KM_DISCREPANCY_SELECT = `
  id,
  event_date,
  is_cancelled,
  police_event_id,
  location,
  frozen_over_60km,
  frozen_suspicious_duplicate,
  road:roads(name),
  shift_lead:profiles!events_shift_lead_id_fkey(full_name, callsign),
  responders:event_responders(
    id,
    responder_id,
    status,
    total_km,
    odometer_start,
    odometer_end,
    odometer_unit,
    profile:profiles(full_name, callsign)
  )
`

const MISSING_TABLE_CODES = new Set(['42P01', 'PGRST205'])

export async function loadHiddenKmDiscrepancyEventIds(): Promise<Set<string>> {
  const { data, error } = await supabase.from('km_gap_hidden_events').select('event_id')
  if (error) {
    if (error.code && MISSING_TABLE_CODES.has(error.code)) return new Set()
    throw new Error(error.message)
  }
  return new Set((data ?? []).map((row) => row.event_id as string))
}

export async function hideEventFromKmDiscrepancy(eventId: string): Promise<void> {
  const { error } = await supabase
    .from('km_gap_hidden_events')
    .upsert({ event_id: eventId }, { onConflict: 'event_id', ignoreDuplicates: true })
  if (error) throw new Error(error.message)
}

export async function loadKmDiscrepancyReport(from: string, to: string): Promise<KmDiscrepancyRow[]> {
  const query = supabase
    .from('events')
    .select(KM_DISCREPANCY_SELECT)
    .gte('event_date', from)
    .lte('event_date', to)
    .order('event_date', { ascending: false })
    .order('id')
  const [events, hiddenEventIds] = await Promise.all([
    fetchAllPages((first, last) => query.range(first, last)),
    loadHiddenKmDiscrepancyEventIds(),
  ])

  return buildKmDiscrepancyRows(
    events as unknown as KmDiscrepancyEventSource[],
    { from, to },
    hiddenEventIds,
  )
}

export async function applyLeadKmFromOdometer(assignmentId: string): Promise<'replaced' | 'already_aligned'> {
  const { data, error } = await supabase
    .from('event_responders')
    .select('id, total_km, odometer_start, odometer_end, odometer_unit')
    .eq('id', assignmentId)
    .single()

  if (error || !data) throw new Error(error?.message ?? 'missing assignment')

  const resolved = resolveLeadKmReplacement({
    total_km: data.total_km,
    odometer_start: data.odometer_start,
    odometer_end: data.odometer_end,
    odometer_unit: data.odometer_unit,
  })
  if (resolved.status === 'invalid') throw new Error('invalid odometer replacement')
  if (resolved.status === 'already_aligned') return 'already_aligned'

  const { data: updated, error: updateError } = await supabase
    .from('event_responders')
    .update({ total_km: resolved.totalKm, updated_at: new Date().toISOString() })
    .eq('id', assignmentId)
    .select('id')
    .maybeSingle()

  if (updateError) throw new Error(updateError.message)
  if (!updated) throw new Error('update blocked')
  return 'replaced'
}

// Gaps smaller than this many km (volunteer odometer vs the lead's km) are settled by the
// database. The SQL function public.auto_approve_small_km_gap() has the same constant:
// supabase/migrations/20261228090000_vehicle_odometer_unit.sql. Change both together.
export const KM_GAP_AUTO_APPROVE_LIMIT = 10

export type SmallKmGapResolution = 'raise_lead' | 'keep_lead' | 'leave_for_admin'

// Mirrors the database rule. gap = odometer km - lead km.
//   0 < gap < limit   -> 'raise_lead'      (the database sets the lead's km to the odometer km)
//   -limit < gap <= 0 -> 'keep_lead'       (the lead's km is already the higher one; gap 0 included)
//   anything else, or a missing number -> 'leave_for_admin'
export function resolveSmallKmGap(
  leadKm: number | null,
  odometerKm: number | null,
): SmallKmGapResolution {
  if (leadKm == null || odometerKm == null) return 'leave_for_admin'
  const gap = odometerKm - leadKm
  if (gap > 0 && gap < KM_GAP_AUTO_APPROVE_LIMIT) return 'raise_lead'
  if (gap <= 0 && gap > -KM_GAP_AUTO_APPROVE_LIMIT) return 'keep_lead'
  return 'leave_for_admin'
}
