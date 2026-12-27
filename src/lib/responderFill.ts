import { plateDigits, plateNumberForSave } from './format'
import {
  EVENT_SECONDARY_LEADS_EMBED,
  formatLeadsCaption,
  mapSecondaryLeadRows,
} from './eventShiftLeads'
import { supabase } from './supabase'
import {
  leadKmPendingNote,
  mineParticipationStamp,
  type EventStatus,
  type ParticipationStatus,
  type StampDescriptor,
} from './status'
import { pickDefaultVehiclePlate, queryVehiclesWithDefaultFallback } from './defaultVehicle'
import { leftoverEventMediaError } from './eventMedia'
import { deriveStoredEventStatus, eventMissingLeadDoneDetails } from './eventStatus'
import { canEditOwnFinalLog } from './responderLogEditWindow'
import { RESPONDER_FINALIZED_AT_FIELD, withFinalizedAt, hasResponderFinalizedAt } from './responderLogEditColumn'
import { ODOMETER_ORDER_ERROR } from './odometer'
import { odometerUnitOf, type OdometerUnit } from './odometerUnit'
import { odometerUnitForReport, type SavedReport } from '../../supabase/functions/_shared/odometerUnit'
import type { EventOrigin } from './shiftBornEvents'
import { DEFAULT_PLATE_TYPE, type PlateType } from './plateTypes'
import {
  mapTreatedPlateRows,
  restoreTreatedPlates,
  settleTreatedPlatePending,
  type TreatedPlate,
} from './treatedPlates'
import { treatmentDetailCompleteError } from './treatmentDetail'

export { plateDigits }

export type ResponderFillDraft = {
  vehicle_plate: string
  odometer_start: string
  odometer_end: string
  route: string
  treatment_detail: string
  treatment_notes: string
  treated_plates: TreatedPlate[]
  treated_plate_pending: string
  treated_plate_pending_type: PlateType
}

export type ResponderFillErrors = Partial<
  Record<
    | 'vehicle_plate'
    | 'odometer_start'
    | 'odometer_end'
    | 'route'
    | 'treatment_detail'
    | 'treated_plates'
    | 'event_media'
    | 'form',
    string
  >
>

export type ResponderVehicleOption = {
  plate: string
  model: string
  /** What readings typed for this vehicle count. Missing means km. */
  odometer_unit?: OdometerUnit
}

export type VehicleRowForFill = {
  plate_number?: string | null
  model?: string | null
  archived?: boolean | null
  is_default?: boolean | null
  odometer_unit?: string | null
}

/**
 * Active cars the responder can pick, plus a saved plate that was archived
 * after the assignment. `selectedPlate` is the saved plate, the starred car,
 * or the only car — the same rule as a fresh fill. `savedReport` is the report as saved:
 * a finished one keeps the unit its readings were typed in.
 */
export function responderVehicleChoices(
  vehicles: VehicleRowForFill[],
  existingPlate?: string | null,
  savedReport?: SavedReport,
): { options: ResponderVehicleOption[]; selectedPlate: string } {
  const existing = existingPlate ? plateDigits(existingPlate) : ''
  const mapped = vehicles
    .map((vehicle) => ({
      plate: plateDigits(String(vehicle.plate_number ?? '')),
      model: String(vehicle.model ?? '').trim(),
      archived: Boolean(vehicle.archived),
      isDefault: Boolean(vehicle.is_default) && !vehicle.archived,
      odometer_unit: vehicle.odometer_unit,
    }))
    .filter((vehicle) => vehicle.plate)
    .filter((vehicle) => !vehicle.archived || vehicle.plate === existing)

  return {
    options: mapped.map(({ plate, model, odometer_unit }) => ({
      plate,
      model,
      odometer_unit: savedReport
        ? odometerUnitForReport({ plate, odometer_unit }, savedReport)
        : odometerUnitOf(odometer_unit),
    })),
    selectedPlate: pickDefaultVehiclePlate(
      mapped.map(({ plate, isDefault }) => ({ plate, isDefault })),
      existing,
    ),
  }
}

/** The unit of the two reading fields while the report can be edited. */
export function chosenOdometerUnit(
  options: ResponderVehicleOption[],
  chosenPlate: string,
): OdometerUnit {
  const plate = plateDigits(chosenPlate)
  return odometerUnitOf(options.find((vehicle) => vehicle.plate === plate)?.odometer_unit)
}

/** Keep a plate the responder already chose; otherwise take the new default. */
export function mergeFillVehicleChoices(
  currentPlate: string,
  options: ResponderVehicleOption[],
  selectedPlate: string,
): string {
  const current = plateDigits(currentPlate)
  if (current && options.some((vehicle) => vehicle.plate === current)) return current
  return selectedPlate
}

export async function fetchResponderVehicleChoices(
  userId: string,
  existingPlate?: string | null,
  savedReport?: SavedReport,
): Promise<{ options: ResponderVehicleOption[]; selectedPlate: string }> {
  const vehicles = await queryVehiclesWithDefaultFallback<VehicleRowForFill>(
    'plate_number, model, archived, is_default, odometer_unit',
    async (select) => {
      const { data, error } = await supabase.from('vehicles').select(select).eq('user_id', userId)
      return { data, error }
    },
  )
  return responderVehicleChoices(vehicles, existingPlate, savedReport)
}

export type ResponderFillContext = {
  eventId: string
  assignmentId: string
  eventStatus: EventStatus
  event_date: string
  police_event_id: string | null
  event_type_name: string | null
  is_cancelled: boolean
  /** Needed so the fill header agrees with the mine list and the detail page. */
  origin: EventOrigin
  ended_at: string | null
  road_name: string | null
  location: string | null
  shift_lead_name: string | null
  /** Lead km (hidden on fill UI); kept for context parity with native apps. */
  totalKm: number | null
  participationStatus: ParticipationStatus
  updated_at: string | null
  finalized_at: string | null
  draft: ResponderFillDraft
  /** Registered vehicles for this user — plate is selected from this list only. */
  vehicles: ResponderVehicleOption[]
  /** The report as loaded. Its unit is the one its saved readings were typed in. */
  savedReport?: SavedReport
}

export function deriveEventStatusAfterParticipation(
  participationStatuses: ParticipationStatus[],
  gate?: { endedAt?: string | null; totalKms?: Array<number | null> },
): EventStatus {
  return deriveStoredEventStatus({
    endedAt: gate?.endedAt,
    responders: participationStatuses.map((status, index) => ({
      status,
      totalKm: gate?.totalKms?.[index] ?? null,
    })),
  })
}

/**
 * Own-row stamp and note for the fill page.
 *
 * The mine list and the event detail both feed `origin` and `missingLeadDetails`
 * into these helpers. The fill page used to omit both, so it told a shift-born
 * responder that `אחמ״ש טרם הזין ק״מ` (meaningless on a shared doc) and said
 * `סיימת לתעד` where the other two screens said `תועד חלקית`.
 */
export function fillHeaderStatus(ctx: {
  participationStatus: ParticipationStatus | null | undefined
  totalKm: number | null
  origin: EventOrigin | null | undefined
  ended_at: string | null | undefined
}): { stamp: StampDescriptor; note: string | null } {
  const missingLeadDetails =
    ctx.origin !== 'shift' && eventMissingLeadDoneDetails(ctx.ended_at)
  return {
    stamp: mineParticipationStamp(ctx.participationStatus, ctx.totalKm, { missingLeadDetails }),
    note: leadKmPendingNote(ctx.participationStatus, ctx.totalKm, ctx.origin, missingLeadDetails),
  }
}

export const RESPONDER_FILL_LOCKED_ERROR = 'לא ניתן לערוך דיווח שהושלם. רק אחמ״ש יכול לערוך.'
export const RESPONDER_FILL_WINDOW_CLOSED_ERROR = 'פג זמן העריכה. רק אחמ״ש יכול לערוך.'
/** Shown on the fill while the event is cancelled. The report itself stays editable. */
export const RESPONDER_FILL_CANCELLED_NOTE = 'האירוע בוטל.'
export const RESPONDER_FILL_NETWORK_ERROR = 'שמירת הדיווח נכשלה. בדקו את החיבור ונסו שוב.'

export type FillWriteGate = 'proceed' | 'locked' | 'already_complete'

/** Completing an already-done assignment is success; draft saves stay locked. */
export function gateResponderFillWrite(input: {
  complete: boolean
  participationStatus: ParticipationStatus
  eventStatus: EventStatus | null | undefined
  finalizedAt?: string | null
  eventCancelled?: boolean
  now?: Date
}): FillWriteGate {
  if (input.participationStatus === 'done') {
    const open = canEditOwnFinalLog({
      participationStatus: 'done',
      finalizedAt: input.finalizedAt ?? null,
      eventStatus: input.eventStatus ?? null,
      eventCancelled: input.eventCancelled ?? false,
      now: input.now ?? new Date(),
    })
    if (open) return 'proceed'
    return input.complete ? 'already_complete' : 'locked'
  }
  if (input.eventStatus === 'done') return 'locked'
  return 'proceed'
}

export function emptyResponderFillDraft(): ResponderFillDraft {
  return {
    vehicle_plate: '',
    odometer_start: '',
    odometer_end: '',
    route: '',
    treatment_detail: '',
    treatment_notes: '',
    treated_plates: [],
    treated_plate_pending: '',
    treated_plate_pending_type: DEFAULT_PLATE_TYPE,
  }
}

/** A device copy saved before plate types existed has none; everything else is kept as typed. */
export function restoreResponderFillDraft(
  stashed: ResponderFillDraft,
  savedPlates: readonly TreatedPlate[] = [],
): ResponderFillDraft {
  return {
    ...stashed,
    treated_plates: restoreTreatedPlates(stashed.treated_plates, savedPlates),
    treated_plate_pending_type: stashed.treated_plate_pending_type ?? DEFAULT_PLATE_TYPE,
  }
}

function parseOptionalNumber(raw: string): number | null | 'invalid' {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const value = Number(trimmed)
  if (Number.isNaN(value)) return 'invalid'
  return value
}

export const NO_LINKED_VEHICLE_FILL_HINT =
  'לא מקושר אליך רכב, לכן אין צורך בלוחית ובמד אוץ. הגעת ברכב שלך? פנו למנהל המערכת.'

export function validateResponderFillDraft(
  draft: ResponderFillDraft,
  mode: 'draft' | 'complete',
  allowedPlates: string[] = [],
  _totalKm: number | null = null,
  unfinishedMediaDraftCount = 0,
  cancelled = false,
): ResponderFillErrors {
  const errors: ResponderFillErrors = {}
  const start = parseOptionalNumber(draft.odometer_start)
  const end = parseOptionalNumber(draft.odometer_end)
  const plate = plateDigits(draft.vehicle_plate)
  const allowed = new Set(allowedPlates.map(plateDigits).filter(Boolean))

  if (start === 'invalid') errors.odometer_start = 'מד אוץ התחלה חייב להיות מספר.'
  if (end === 'invalid') errors.odometer_end = 'מד אוץ סיום חייב להיות מספר.'

  if (mode === 'complete') {
    // Only the first responder on an event must own a car; one without a linked
    // car rode along, so there is no plate or odometer to report.
    const rodeAlong = allowed.size === 0 && !plate
    if (!rodeAlong) {
      if (!plate) errors.vehicle_plate = 'יש לבחור רכב.'
      else if (allowed.size > 0 && !allowed.has(plate)) {
        errors.vehicle_plate = 'יש לבחור רכב מהרשימה המקושרת למשתמש.'
      } else if (allowed.size === 0) {
        errors.vehicle_plate = 'לא מקושר רכב למשתמש. פנו למנהל המערכת.'
      }
      if (start == null || start === 'invalid') errors.odometer_start = 'יש למלא מד אוץ התחלה.'
      if (end == null || end === 'invalid') errors.odometer_end = 'יש למלא מד אוץ סיום.'
    }
    if (!draft.route.trim()) errors.route = 'יש למלא נתיב נסיעה.'
    const detailError = treatmentDetailCompleteError(draft.treatment_detail, cancelled)
    if (detailError) errors.treatment_detail = detailError
    const settled = settleTreatedPlatePending(
      draft.treated_plate_pending_type,
      draft.treated_plate_pending,
      draft.treated_plates,
      mode,
    )
    if (!settled.ok) errors.treated_plates = settled.error
    const leftoverMedia = leftoverEventMediaError(unfinishedMediaDraftCount, mode)
    if (leftoverMedia) errors.event_media = leftoverMedia
  }

  // Live + submit: an equal pair is allowed (0/0 included); only reversed is wrong.
  if (
    !errors.odometer_end &&
    typeof start === 'number' &&
    typeof end === 'number' &&
    end < start
  ) {
    errors.odometer_end = ODOMETER_ORDER_ERROR
  }

  return errors
}

/** Field-level odometer check for immediate UI feedback. */
export function odometerRangeError(
  odometerStart: string,
  odometerEnd: string,
): string | undefined {
  const start = parseOptionalNumber(odometerStart)
  const end = parseOptionalNumber(odometerEnd)
  if (typeof start !== 'number' || typeof end !== 'number') return undefined
  if (end < start) return ODOMETER_ORDER_ERROR
  return undefined
}

/** Display-only end − start. Null until both readings are numbers and end ≥ start. */
export function odometerDelta(odometerStart: string, odometerEnd: string): number | null {
  const start = parseOptionalNumber(odometerStart)
  const end = parseOptionalNumber(odometerEnd)
  if (typeof start !== 'number' || typeof end !== 'number') return null
  if (end < start) return null
  return end - start
}

export async function fetchResponderFillContext(
  eventId: string,
  userId: string,
): Promise<ResponderFillContext | null> {
  const eventSelect = await withFinalizedAt(`
          id, status, event_date, police_event_id, location, is_cancelled,
          origin, ended_at,
          event_type:event_types(name),
          road:roads(name),
          shift_lead:profiles!events_shift_lead_id_fkey(full_name, callsign),
          ${EVENT_SECONDARY_LEADS_EMBED},
          responders:event_responders(
            id, responder_id, vehicle_plate, odometer_start, odometer_end, odometer_unit,
            total_km, route, treatment_detail, treatment_notes, status, updated_at,
            ${RESPONDER_FINALIZED_AT_FIELD}
            treated_plates:event_treated_plates(plate_type, plate_number, model, color, left_where, manufacturer, logo_slug, sort_order)
          )
        `)
  const [{ data: event, error: eventError }, vehicles] = await Promise.all([
    supabase.from('events').select(eventSelect).eq('id', eventId).maybeSingle(),
    queryVehiclesWithDefaultFallback(
      'plate_number, model, archived, is_default, odometer_unit',
      async (select) => {
        const { data, error } = await supabase
          .from('vehicles')
          .select(select)
          .eq('user_id', userId)
        return { data, error }
      },
    ),
  ])

  if (eventError) {
    // Nested embed can fail if PostgREST cannot resolve the FK — fall back once.
    if (/event_treated_plates|could not find|relationship/i.test(eventError.message)) {
      return fetchResponderFillContextWithPlateQuery(eventId, userId)
    }
    throw new Error(eventError.message)
  }
  if (!event) return null

  const row = event as unknown as {
    id: string
    status: EventStatus
    event_date: string
    police_event_id: string | null
    location: string | null
    is_cancelled: boolean
    origin: EventOrigin
    ended_at: string | null
    event_type: { name: string } | null
    road: { name: string } | null
    shift_lead: { full_name: string; callsign: string } | null
    secondary_leads?: unknown
    responders: {
      id: string
      responder_id: string
      vehicle_plate: string | null
      odometer_start: number | null
      odometer_end: number | null
      odometer_unit: string
      total_km: number | null
      route: string | null
      treatment_detail: string | null
      treatment_notes: string | null
      status: ParticipationStatus
      updated_at: string | null
      finalized_at?: string | null
      treated_plates?: {
        plate_type: string | null
        plate_number: string | null
        model: string | null
        color: string | null
        left_where: string | null
        manufacturer: string | null
        logo_slug: string | null
        sort_order: number | null
      }[]
    }[]
  }

  const mine = (row.responders ?? []).find((responder) => responder.responder_id === userId)
  if (!mine) return null

  return buildResponderFillContext(row, mine, vehicles ?? [], mapTreatedPlateRows(mine.treated_plates))
}

async function fetchResponderFillContextWithPlateQuery(
  eventId: string,
  userId: string,
): Promise<ResponderFillContext | null> {
  const eventSelect = await withFinalizedAt(`
          id, status, event_date, police_event_id, location, is_cancelled,
          origin, ended_at,
          event_type:event_types(name),
          road:roads(name),
          shift_lead:profiles!events_shift_lead_id_fkey(full_name, callsign),
          ${EVENT_SECONDARY_LEADS_EMBED},
          responders:event_responders(
            id, responder_id, vehicle_plate, odometer_start, odometer_end, odometer_unit,
            total_km, route, treatment_detail, treatment_notes, status, updated_at,
            ${RESPONDER_FINALIZED_AT_FIELD}
          )
        `)
  const [{ data: event, error: eventError }, vehicles] = await Promise.all([
    supabase.from('events').select(eventSelect).eq('id', eventId).maybeSingle(),
    queryVehiclesWithDefaultFallback(
      'plate_number, model, archived, is_default, odometer_unit',
      async (select) => {
        const { data, error } = await supabase
          .from('vehicles')
          .select(select)
          .eq('user_id', userId)
        return { data, error }
      },
    ),
  ])

  if (eventError) throw new Error(eventError.message)
  if (!event) return null

  const row = event as unknown as {
    id: string
    status: EventStatus
    event_date: string
    police_event_id: string | null
    location: string | null
    is_cancelled: boolean
    origin: EventOrigin
    ended_at: string | null
    event_type: { name: string } | null
    road: { name: string } | null
    shift_lead: { full_name: string; callsign: string } | null
    secondary_leads?: unknown
    responders: {
      id: string
      responder_id: string
      vehicle_plate: string | null
      odometer_start: number | null
      odometer_end: number | null
      odometer_unit: string
      total_km: number | null
      route: string | null
      treatment_detail: string | null
      treatment_notes: string | null
      status: ParticipationStatus
      updated_at: string | null
      finalized_at?: string | null
    }[]
  }

  const mine = (row.responders ?? []).find((responder) => responder.responder_id === userId)
  if (!mine) return null

  const { data: plates, error: platesError } = await supabase
    .from('event_treated_plates')
    .select('plate_type, plate_number, model, color, left_where, manufacturer, logo_slug, sort_order')
    .eq('event_responder_id', mine.id)
    .order('sort_order')

  if (platesError) throw new Error(platesError.message)

  return buildResponderFillContext(row, mine, vehicles ?? [], mapTreatedPlateRows(plates))
}

function buildResponderFillContext(
  row: {
    id: string
    status: EventStatus
    event_date: string
    police_event_id: string | null
    location: string | null
    is_cancelled: boolean
    origin: EventOrigin
    ended_at: string | null
    event_type: { name: string } | null
    road: { name: string } | null
    shift_lead: { full_name: string; callsign: string } | null
    secondary_leads?: unknown
  },
  mine: {
    id: string
    vehicle_plate: string | null
    odometer_start: number | null
    odometer_end: number | null
    odometer_unit: string
    total_km: number | null
    route: string | null
    treatment_detail: string | null
    treatment_notes: string | null
    status: ParticipationStatus
    updated_at: string | null
    finalized_at?: string | null
  },
  vehicles: VehicleRowForFill[],
  treatedPlates: TreatedPlate[],
): ResponderFillContext {
  const totalKm = mine.total_km
  const odometerStart =
    mine.odometer_start != null ? String(mine.odometer_start) : ''
  const odometerEnd =
    mine.odometer_end != null ? String(mine.odometer_end) : ''

  const savedReport: SavedReport = {
    status: mine.status,
    plate: plateDigits(mine.vehicle_plate ?? ''),
    odometer_unit: mine.odometer_unit,
  }
  const { options: vehicleOptions, selectedPlate } = responderVehicleChoices(
    vehicles,
    mine.vehicle_plate,
    savedReport,
  )

  return {
    eventId: row.id,
    assignmentId: mine.id,
    eventStatus: row.status,
    event_date: row.event_date,
    police_event_id: row.police_event_id,
    event_type_name: row.event_type?.name ?? null,
    is_cancelled: row.is_cancelled ?? false,
    origin: row.origin ?? 'manual',
    ended_at: row.ended_at,
    road_name: row.road?.name ?? null,
    location: row.location,
    shift_lead_name:
      formatLeadsCaption(row.shift_lead, mapSecondaryLeadRows(row.secondary_leads)) ||
      null,
    totalKm,
    participationStatus: mine.status,
    updated_at: mine.updated_at,
    finalized_at: mine.finalized_at ?? null,
    vehicles: vehicleOptions,
    savedReport,
    draft: {
      vehicle_plate: selectedPlate,
      odometer_start: odometerStart,
      odometer_end: odometerEnd,
      route: mine.route ?? '',
      treatment_detail: mine.treatment_detail ?? '',
      treatment_notes: mine.treatment_notes ?? '',
      treated_plates: treatedPlates,
      treated_plate_pending: '',
      treated_plate_pending_type: DEFAULT_PLATE_TYPE,
    },
  }
}

async function refreshEventStatus(eventId: string): Promise<EventStatus | null> {
  const { data, error } = await supabase.rpc('apply_event_status_from_participations', {
    p_event_id: eventId,
  })
  if (error) return null
  return data as EventStatus
}

async function saveParticipation(input: {
  assignmentId: string
  eventId: string
  draft: ResponderFillDraft
  status: ParticipationStatus
}): Promise<{ ok: true; eventStatus: EventStatus | null } | { ok: false; error: string }> {
  const start = parseOptionalNumber(input.draft.odometer_start)
  const end = parseOptionalNumber(input.draft.odometer_end)
  if (start === 'invalid' || end === 'invalid') {
    return { ok: false, error: 'קילומטרים חייבים להיות מספר.' }
  }

  const rowSelect = (await hasResponderFinalizedAt())
    ? 'status, finalized_at, event:events!inner(status, is_cancelled)'
    : 'status, event:events!inner(status, is_cancelled)'
  const { data, error: currentError } = await supabase
    .from('event_responders')
    .select(rowSelect)
    .eq('id', input.assignmentId)
    .maybeSingle()

  type NestedEvent = { status: EventStatus; is_cancelled?: boolean }
  type LockRow = {
    status: ParticipationStatus
    finalized_at?: string | null
    event?: NestedEvent | NestedEvent[] | null
  }
  const current = data as unknown as LockRow | null

  if (currentError) {
    return { ok: false, error: RESPONDER_FILL_NETWORK_ERROR }
  }
  if (!current) {
    return { ok: false, error: 'לא נמצא דיווח לעדכון.' }
  }

  const complete = input.status === 'done'
  const participationStatus = current.status
  const finalizedAt = current.finalized_at ?? null
  const nestedEvent = current.event
  const resolvedEvent = Array.isArray(nestedEvent) ? nestedEvent[0] : nestedEvent
  const eventStatusRaw = resolvedEvent?.status
  const eventCancelled = resolvedEvent?.is_cancelled ?? false
  const gate = gateResponderFillWrite({
    complete,
    participationStatus,
    eventStatus: eventStatusRaw,
    finalizedAt,
    eventCancelled,
  })
  if (gate === 'already_complete') {
    return { ok: true, eventStatus: eventStatusRaw ?? null }
  }
  if (gate === 'locked') {
    return {
      ok: false,
      error:
        participationStatus === 'done' && finalizedAt
          ? RESPONDER_FILL_WINDOW_CLOSED_ERROR
          : RESPONDER_FILL_LOCKED_ERROR,
    }
  }

  const editingFinished = participationStatus === 'done'

  const fieldWrite = {
    vehicle_plate: plateNumberForSave(input.draft.vehicle_plate),
    odometer_start: start,
    odometer_end: end,
    route: input.draft.route.trim() || null,
    treatment_detail: input.draft.treatment_detail.trim() || null,
    treatment_notes: input.draft.treatment_notes.trim() || null,
    updated_at: new Date().toISOString(),
  }

  // The first finish writes in_progress so plates can be saved before done.
  // A report already inside the 12-hour window stays done; plate writes are open then.
  const { data: updated, error } = await supabase
    .from('event_responders')
    .update({
      ...fieldWrite,
      status: editingFinished ? 'done' : 'in_progress',
    })
    .eq('id', input.assignmentId)
    .select('id')
    .maybeSingle()

  if (error) {
    if (complete && (await participationIsDone(input.assignmentId))) {
      return { ok: true, eventStatus: await refreshEventStatus(input.eventId) }
    }
    return { ok: false, error: RESPONDER_FILL_NETWORK_ERROR }
  }
  if (!updated) {
    if (editingFinished) {
      return { ok: false, error: RESPONDER_FILL_WINDOW_CLOSED_ERROR }
    }
    if (complete && (await participationIsDone(input.assignmentId))) {
      return { ok: true, eventStatus: await refreshEventStatus(input.eventId) }
    }
    return { ok: false, error: RESPONDER_FILL_LOCKED_ERROR }
  }

  const { error: deletePlatesError } = await supabase
    .from('event_treated_plates')
    .delete()
    .eq('event_responder_id', input.assignmentId)
  if (deletePlatesError) {
    return { ok: false, error: RESPONDER_FILL_NETWORK_ERROR }
  }
  if (input.draft.treated_plates.length > 0) {
    const { error: plateError } = await supabase.from('event_treated_plates').insert(
      input.draft.treated_plates.map((row, index) => ({
        event_responder_id: input.assignmentId,
        plate_type: row.plate_type,
        plate_number: row.plate_number,
        model: row.model,
        color: row.color,
        left_where: row.left_where?.trim() || null,
        manufacturer: row.manufacturer?.trim() || null,
        logo_slug: row.logo_slug?.trim() || null,
        sort_order: index,
      })),
    )
    if (plateError) return { ok: false, error: RESPONDER_FILL_NETWORK_ERROR }
  }

  if (complete) {
    const { data: completed, error: doneError } = await supabase
      .from('event_responders')
      .update({
        status: 'done',
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.assignmentId)
      .select('id')
      .maybeSingle()
    if ((doneError || !completed) && !(await participationIsDone(input.assignmentId))) {
      return {
        ok: false,
        error: doneError ? RESPONDER_FILL_NETWORK_ERROR : RESPONDER_FILL_LOCKED_ERROR,
      }
    }
  }

  const eventStatus = await refreshEventStatus(input.eventId)
  return { ok: true, eventStatus }
}

async function participationIsDone(assignmentId: string): Promise<boolean> {
  const { data } = await supabase
    .from('event_responders')
    .select('status')
    .eq('id', assignmentId)
    .maybeSingle()
  return data?.status === 'done'
}

export async function saveResponderFillDraft(input: {
  assignmentId: string
  eventId: string
  draft: ResponderFillDraft
  allowedPlates: string[]
  totalKm: number | null
  cancelled?: boolean
}): Promise<
  | { ok: true; eventStatus: EventStatus | null }
  | { ok: false; error: string; fieldErrors?: ResponderFillErrors }
> {
  const fieldErrors = validateResponderFillDraft(
    input.draft,
    'draft',
    input.allowedPlates,
    input.totalKm,
    0,
    input.cancelled ?? false,
  )
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, error: 'בדקו את השדות המסומנים.', fieldErrors }
  }
  return saveParticipation({ ...input, status: 'in_progress' })
}

export async function completeResponderFill(input: {
  assignmentId: string
  eventId: string
  draft: ResponderFillDraft
  allowedPlates: string[]
  totalKm: number | null
  unfinishedMediaDraftCount?: number
  cancelled?: boolean
}): Promise<
  | { ok: true; eventStatus: EventStatus | null }
  | { ok: false; error: string; fieldErrors?: ResponderFillErrors }
> {
  const settled = settleTreatedPlatePending(
    input.draft.treated_plate_pending_type,
    input.draft.treated_plate_pending,
    input.draft.treated_plates,
    'complete',
  )
  if (!settled.ok) {
    return {
      ok: false,
      error: 'יש למלא את כל שדות החובה לפני סיום הדיווח.',
      fieldErrors: { treated_plates: settled.error },
    }
  }
  const draft = {
    ...input.draft,
    treated_plates: settled.plates,
    treated_plate_pending: '',
    treated_plate_pending_type: DEFAULT_PLATE_TYPE,
  }
  const fieldErrors = validateResponderFillDraft(
    draft,
    'complete',
    input.allowedPlates,
    input.totalKm,
    input.unfinishedMediaDraftCount ?? 0,
    input.cancelled ?? false,
  )
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, error: 'יש למלא את כל שדות החובה לפני סיום הדיווח.', fieldErrors }
  }
  return saveParticipation({ ...input, draft, status: 'done' })
}
