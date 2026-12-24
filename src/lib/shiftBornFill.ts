import { EVENT_DONE_NEEDS_END_ERROR, EVENT_DONE_NEEDS_KM_ERROR } from './eventStatus'
import {
  fetchEventLookups,
  POLICE_EVENT_ID_DUPLICATE_ERROR,
  type LookupOption,
} from './eventForm'
import { SHIFT_CREW_EDIT_EXPIRED_MESSAGE } from './shiftCrewEditLimit'
import { shiftBornEventTypePatch } from './shiftEventTypeTotals'
import { fetchEventDetail, type EventDetail } from './events'
import { buildShiftBornFillRpcParams, followServerLeadWhenUntouched } from './shiftBornFillLead'
import { refreshShiftLogStatus } from './shiftForm'
import {
  COUNT_DECREASE_BLOCKED,
  SHIFT_BORN_DONE_LOCKED,
  SHIFT_BORN_TOO_EARLY,
  SHIFT_BORN_CANCELLED_LOCKED,
  STALE_SAVE_MESSAGE,
} from './shiftBornEvents'
import type { EventStatus } from './status'
import { supabase } from './supabase'
import { mapTreatedPlateRows, restoreTreatedPlates, type TreatedPlate } from './treatedPlates'
import { shouldRetryShiftBornSaveWithoutOnSitePatrol } from './onSitePatrol'
import { treatmentDetailCompleteError } from './treatmentDetail'

/** The RPC refuses a chosen אחמ״ש who is inactive or lost the role. */
const SHIFT_LEAD_CURRENT_INVALID_ERROR =
  'לאחמ״ש הנוכחי של האירוע אין תפקיד אחמ״ש, ולכן אי אפשר להחליף אותו כאן. בחרו אותו שוב או פנו למנהל.'
const SHIFT_LEAD_INVALID_ERROR = 'האחמ״ש שנבחר אינו פעיל או אינו בעל תפקיד אחמ״ש.'

export type ShiftBornFillDraft = {
  police_event_id: string
  treatment_detail: string
  treatment_notes: string
  road_id: string
  location: string
  /** ניידת במקום. Empty when the report does not show the field. */
  on_site_patrol: string
  treated: { vehicle_kind_id: string; quantity: number }[]
  treated_plates: TreatedPlate[]
  /** The event's main אחמ״ש. Empty when the draft came from a place that does not show it. */
  shift_lead_id: string
}

export type ShiftBornFillContext = {
  event: EventDetail
  vehicleKinds: LookupOption[]
  roads: LookupOption[]
  eventTypes: LookupOption[]
  draft: ShiftBornFillDraft
  expected_updated_at: string
}

export type ShiftBornFillErrors = Partial<
  Record<'road_id' | 'location' | 'treatment_detail', string>
>

/**
 * Completion bar for a shift-born treatment record.
 *
 * This door into the record previously validated nothing, so the same treatment a
 * responder must fill in five fields could be completed empty from here. The bar is
 * the subset of the responder rule that a shift-born event can actually answer:
 * where it happened and what was done. Draft saves are never blocked.
 * A cancelled event keeps the place fields and has no פירוט minimum:
 * blank and short text are both valid.
 *
 * No end time and no KM: the shift carries the one odometer pair, and this record
 * has no field for either, so asking for them would block completion for good.
 */
export function shiftBornCompleteErrors(
  draft: ShiftBornFillDraft,
  cancelled = false,
): ShiftBornFillErrors {
  const errors: ShiftBornFillErrors = {}
  if (!draft.road_id) errors.road_id = 'יש לבחור כביש'
  if (!draft.location.trim()) errors.location = 'יש להזין מיקום'
  const detailError = treatmentDetailCompleteError(draft.treatment_detail, cancelled)
  if (detailError) errors.treatment_detail = detailError
  return errors
}

/**
 * Device copy of the shared report, with the version the edits were typed over and
 * the main אחמ״ש the server held then.
 */
export type ShiftBornStash = ShiftBornFillDraft & {
  base_updated_at?: string
  base_shift_lead_id?: string
}

/**
 * Prefer device edits over the server copy, but say when a teammate saved after
 * they were typed: the page keeps the server's token, so the next save would
 * otherwise replace the teammate's text without a word.
 */
export function resolveShiftBornStash(
  server: { draft: ShiftBornFillDraft; expected_updated_at: string },
  stashed: ShiftBornStash | null,
): { draft: ShiftBornFillDraft; restored: boolean; serverMovedOn: boolean } {
  if (!stashed) return { draft: server.draft, restored: false, serverMovedOn: false }
  const { base_updated_at: base, base_shift_lead_id: baseLeadId, ...stashedFields } = stashed
  // A device copy from before the lead field existed keeps the server's lead.
  const withLead: ShiftBornFillDraft = {
    ...stashedFields,
    shift_lead_id: stashedFields.shift_lead_id ?? server.draft.shift_lead_id,
    // A device copy from before ניידת במקום keeps the server's text.
    on_site_patrol: stashedFields.on_site_patrol ?? server.draft.on_site_patrol,
    treated_plates: restoreTreatedPlates(
      stashedFields.treated_plates,
      server.draft.treated_plates,
    ),
  }
  // A picker left alone follows a teammate's newer lead; restoring the old one
  // would move the lead back on the next save.
  const typed =
    baseLeadId === undefined
      ? withLead
      : followServerLeadWhenUntouched(withLead, baseLeadId, server.draft.shift_lead_id)
  if (JSON.stringify(typed) === JSON.stringify(server.draft)) {
    return { draft: server.draft, restored: false, serverMovedOn: false }
  }
  return { draft: typed, restored: true, serverMovedOn: base !== server.expected_updated_at }
}

export function emptyShiftBornFillDraft(): ShiftBornFillDraft {
  return {
    police_event_id: '',
    treatment_detail: '',
    treatment_notes: '',
    road_id: '',
    location: '',
    on_site_patrol: '',
    treated: [],
    treated_plates: [],
    shift_lead_id: '',
  }
}

export type ShiftBornEventFillRow = {
  id: string
  typeName: string
  status: EventStatus
  expected_updated_at: string
  draft: ShiftBornFillDraft
  /** The server copy as of the last load or save; `draft` differs only after an edit. */
  saved: ShiftBornFillDraft
}

/** Inline rows the user edited. Saving an untouched row would collide with teammates. */
export function bornRowsToSave(rows: ShiftBornEventFillRow[]): ShiftBornEventFillRow[] {
  return rows.filter((row) => JSON.stringify(row.draft) !== JSON.stringify(row.saved))
}

export function shiftBornEventFillRowsFrom(
  events: ReadonlyArray<{
    id: string
    status: EventStatus
    police_event_id: string | null
    treatment_detail: string | null
    treatment_notes: string | null
    road_id?: string | null
    location?: string | null
    on_site_patrol?: string | null
    updated_at?: string | null
    event_type: { name: string } | null
    treated: ReadonlyArray<{ vehicle_kind_id?: string | null; quantity?: number | null }>
    treated_plates?: ReadonlyArray<{
      plate_type?: string | null
      plate_number?: string | null
      model?: string | null
      color?: string | null
      left_where?: string | null
      manufacturer?: string | null
      logo_slug?: string | null
      sort_order?: number | null
    }>
  }>,
): ShiftBornEventFillRow[] {
  return events.flatMap((event) => {
    if (!event.updated_at) return []
    const draft: ShiftBornFillDraft = {
      police_event_id: event.police_event_id ?? '',
      treatment_detail: event.treatment_detail ?? '',
      treatment_notes: event.treatment_notes ?? '',
      road_id: event.road_id ?? '',
      location: event.location ?? '',
      on_site_patrol: event.on_site_patrol ?? '',
      treated: event.treated.flatMap((row) => {
        if (!row.vehicle_kind_id || !row.quantity || row.quantity <= 0) return []
        return [{ vehicle_kind_id: row.vehicle_kind_id, quantity: row.quantity }]
      }),
      treated_plates: mapTreatedPlateRows(event.treated_plates),
      shift_lead_id: '',
    }
    return [
      {
        id: event.id,
        typeName: event.event_type?.name ?? 'אירוע',
        status: event.status,
        expected_updated_at: event.updated_at,
        draft,
        saved: draft,
      },
    ]
  })
}

export async function fetchShiftBornFillContext(
  eventId: string,
): Promise<ShiftBornFillContext | null> {
  const [event, lookups] = await Promise.all([fetchEventDetail(eventId), fetchEventLookups()])
  if (!event || event.origin !== 'shift') return null

  const [{ data: treated, error }, { data: plates, error: platesError }] = await Promise.all([
    supabase.from('event_treated_vehicles').select('vehicle_kind_id, quantity').eq('event_id', eventId),
    supabase
      .from('event_treated_plates')
      .select('plate_type, plate_number, model, color, left_where, manufacturer, logo_slug, sort_order')
      .eq('event_id', eventId)
      .order('sort_order'),
  ])

  if (error) throw new Error(error.message)
  if (platesError) throw new Error(platesError.message)

  return {
    event,
    vehicleKinds: lookups.vehicleKinds,
    roads: lookups.roads,
    eventTypes: lookups.eventTypes,
    expected_updated_at: event.updated_at,
    draft: {
      police_event_id: event.police_event_id ?? '',
      treatment_detail: event.treatment_detail ?? '',
      treatment_notes: event.treatment_notes ?? '',
      road_id: event.road_id ?? '',
      location: event.location ?? '',
      on_site_patrol: event.on_site_patrol ?? '',
      treated: (treated ?? []).map((row) => ({
        vehicle_kind_id: row.vehicle_kind_id as string,
        quantity: row.quantity as number,
      })),
      treated_plates: mapTreatedPlateRows(plates),
      shift_lead_id: event.shift_lead_id ?? '',
    },
  }
}

/** Raised by the database when the crew's window on a shift has closed. */
const CREW_WINDOW_CLOSED_MESSAGE = 'חלון התיעוד של המשמרת נסגר.'

/** The RPC's own Hebrew refusals say what to do; show them as they are. */
export function shiftBornFillErrorMessage(message: string | undefined): string {
  if (message?.includes(STALE_SAVE_MESSAGE)) return STALE_SAVE_MESSAGE
  if (message?.includes(COUNT_DECREASE_BLOCKED)) return COUNT_DECREASE_BLOCKED
  if (message?.includes(SHIFT_BORN_TOO_EARLY)) return SHIFT_BORN_TOO_EARLY
  if (message?.includes(SHIFT_BORN_DONE_LOCKED)) return SHIFT_BORN_DONE_LOCKED
  if (message?.includes(CREW_WINDOW_CLOSED_MESSAGE)) return SHIFT_CREW_EDIT_EXPIRED_MESSAGE
  if (message?.includes('event_cancelled')) return SHIFT_BORN_CANCELLED_LOCKED
  if (message?.includes('אין הרשאה')) return 'אין הרשאה'
  if (message?.includes(SHIFT_LEAD_CURRENT_INVALID_ERROR)) return SHIFT_LEAD_CURRENT_INVALID_ERROR
  if (message?.includes(SHIFT_LEAD_INVALID_ERROR)) return SHIFT_LEAD_INVALID_ERROR
  if (message?.includes('יש לבחור סוג אירוע')) return 'יש לבחור סוג אירוע.'
  if (message?.includes(EVENT_DONE_NEEDS_END_ERROR)) return EVENT_DONE_NEEDS_END_ERROR
  if (message?.includes(EVENT_DONE_NEEDS_KM_ERROR)) return EVENT_DONE_NEEDS_KM_ERROR
  if (message?.includes(POLICE_EVENT_ID_DUPLICATE_ERROR)) return POLICE_EVENT_ID_DUPLICATE_ERROR
  return 'שמירת האירוע נכשלה. בדקו את החיבור ונסו שוב.'
}

export async function saveShiftBornEventFill(input: {
  eventId: string
  expectedUpdatedAt: string
  draft: ShiftBornFillDraft
  complete: boolean
  reopen?: boolean
  /** The main אחמ״ש the server holds now. */
  savedShiftLeadId?: string | null
}): Promise<{ ok: true; updated_at: string } | { ok: false; error: string }> {
  const params = buildShiftBornFillRpcParams(input)
  let { data, error } = await supabase.rpc('save_shift_born_event_fill', params)
  if (
    error &&
    shouldRetryShiftBornSaveWithoutOnSitePatrol({
      code: error.code,
      message: error.message,
      onSitePatrol: input.draft.on_site_patrol,
    })
  ) {
    const { p_on_site_patrol: _omit, ...withoutPatrol } = params
    ;({ data, error } = await supabase.rpc('save_shift_born_event_fill', withoutPatrol))
  }

  if (error) {
    return { ok: false, error: shiftBornFillErrorMessage(error.message) }
  }

  const { data: parent } = await supabase
    .from('events')
    .select('shift_id')
    .eq('id', input.eventId)
    .maybeSingle()
  if (parent?.shift_id) {
    await refreshShiftLogStatus(parent.shift_id as string)
  }

  return { ok: true, updated_at: data as string }
}

/** Shift manager, admin or super admin: one column on this event, plus the shift's stored type tally. */
export async function saveShiftBornEventType(input: {
  eventId: string
  previousTypeId: string | null | undefined
  nextTypeId: string
  expectedUpdatedAt: string
}): Promise<{ ok: true; updated_at: string } | { ok: false; error: string } | { ok: true; unchanged: true }> {
  const patch = shiftBornEventTypePatch(input.previousTypeId, input.nextTypeId)
  if (!patch) return { ok: true, unchanged: true }

  const { data, error } = await supabase.rpc('set_shift_born_event_type', {
    p_event_id: input.eventId,
    p_event_type_id: patch.event_type_id,
    p_expected_updated_at: input.expectedUpdatedAt,
  })
  if (error) return { ok: false, error: shiftBornFillErrorMessage(error.message) }
  return { ok: true, updated_at: data as string }
}
