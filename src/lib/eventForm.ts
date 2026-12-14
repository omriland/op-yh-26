import { sortByRoadName } from './roadSort'
import { parseVolunteerStatus, type VolunteerStatus } from './volunteerStatus'
import { supabase } from './supabase'
import type { EventStatus, ParticipationStatus } from './status'
import { fillReadyNotifyIds } from './fillReadyNotify'
import { notifyFillReady } from './responderFillToken'
import { planTrackingSync } from './liveTrack'
import { startResponderTracking, stopResponderTracking } from './liveTrackApi'
import {
  applyAutoGeocodeToLocationPayload,
  eventGeocodeQuery,
  eventNeedsPersistedGeocode,
} from './eventGeocode'
import { geocodePlaceQuery } from './googlePlaces'
import { digitsOnly, isCompleteTimeInput, policeEventIdForInput, policeEventIdKey } from './format'
import {
  LOCATION_REQUIRED_ERROR,
  districtNeedsStation,
  districtsWithSystemFirst,
  needsPlacesLocation,
} from './systemDistricts'
import {
  emptyLocationPinMeta,
  locationPinIsLocked,
  type LocationPinSource,
} from './locationPin'
import {
  EVENT_SECONDARY_LEADS_EMBED,
  LEAD_AS_RESPONDER_ERROR,
  createTimeCreatorSecondary,
  mapSecondaryLeadRows,
  newResponderLeadConflicts,
  type SecondaryLead,
} from './eventShiftLeads'
import {
  deriveStoredEventStatus,
  EVENT_DONE_NEEDS_END_ERROR,
  EVENT_DONE_NEEDS_KM_ERROR,
} from './eventStatus'
import { ASSIGNED_VOLUNTEER_EVENT_EDIT_ERROR, isAssignedVolunteerEventEditBlocked } from './assignedVolunteerEventEdit'
import { isForeignShiftLeadEvent } from './foreignEventEdit'
import { jointSaveDecision, type JointEventOrigin, type JointEventRow } from './jointEvents'
import {
  EVENT_EDIT_LOCKED_TOOLTIP,
  isEventEditAgeLocked,
  type LockedLeadKmWrite,
} from './eventEditLock'
import {
  PATROL_CALLSIGN_NUMBER_LABEL,
  formatPatrolCallsign,
  patrolCallsignNumberForInput,
  patrolCallsignPrefixForInput,
  resolvePatrolCallsign,
} from './patrolCallsign'

export {
  PATROL_CALLSIGN_PREFIX_MAX_LENGTH,
  PATROL_CALLSIGN_NUMBER_MAX_LENGTH,
  PATROL_CALLSIGN_PREFIX_LABEL,
  PATROL_CALLSIGN_NUMBER_LABEL,
  PATROL_CALLSIGN_PREFIX_PLACEHOLDER,
  PATROL_CALLSIGN_NUMBER_PLACEHOLDER,
  PATROL_CALLSIGN_NUMBER_ERROR,
  formatPatrolCallsign,
  patrolCallsignNumberForInput,
  patrolCallsignPrefixForInput,
  splitPatrolCallsign,
} from './patrolCallsign'

export type LookupOption = { id: string; name: string; code?: string | null }

/** Closed-list name for "other" — shows an optional short details field. */
export const OTHER_EVENT_TYPE_NAME = 'אחר'
export const EVENT_TYPE_DETAIL_MAX_LENGTH = 80
export const STATION_MAX_LENGTH = 80
/** Optional מיקום הנת״צ, same short-text cap as תחנה and פירוט. */
export const BUS_LANE_LOCATION_MAX_LENGTH = 80
export const LEAD_KM_MAX_DIGITS = 3
/** @deprecated Use PATROL_CALLSIGN_PREFIX_MAX_LENGTH / NUMBER. Kept for old tests. */
export const PATROL_CALLSIGN_MAX_LENGTH = 16

export function leadKmForInput(raw: string): string {
  return digitsOnly(raw).slice(0, LEAD_KM_MAX_DIGITS)
}

/** @deprecated Combined field — prefer prefix + number helpers. */
export function patrolCallsignForInput(raw: string): string {
  return raw.slice(0, PATROL_CALLSIGN_MAX_LENGTH)
}

export function isOtherEventTypeName(name: string | null | undefined): boolean {
  return (name ?? '').trim() === OTHER_EVENT_TYPE_NAME
}

export function isOtherEventTypeId(
  eventTypeId: string,
  eventTypes: { id: string; name: string }[],
): boolean {
  const name = eventTypes.find((row) => row.id === eventTypeId)?.name
  return isOtherEventTypeName(name)
}

export function eventTypeDetailForSave(input: {
  eventTypeId: string
  eventTypes: { id: string; name: string }[]
  detail: string
}): string | null {
  if (!isOtherEventTypeId(input.eventTypeId, input.eventTypes)) return null
  const trimmed = input.detail.trim()
  if (!trimmed) return null
  return trimmed.slice(0, EVENT_TYPE_DETAIL_MAX_LENGTH)
}

export function stationForSave(input: {
  districtId: string
  districts: { id: string; code?: string | null }[]
  station: string
}): string | null {
  if (!districtNeedsStation(input.districts, input.districtId)) return null
  const trimmed = input.station.trim()
  if (!trimmed) return null
  return trimmed.slice(0, STATION_MAX_LENGTH)
}

/** Keep typed spaces; only the stored value is trimmed. */
export function busLaneLocationForInput(raw: string): string {
  return raw.slice(0, BUS_LANE_LOCATION_MAX_LENGTH)
}

/** Optional. Blank saves as null. Longer text is cut to the short-field cap. */
export function busLaneLocationForSave(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? '').trim()
  if (!trimmed) return null
  return trimmed.slice(0, BUS_LANE_LOCATION_MAX_LENGTH)
}

export type AssignableUser = {
  id: string
  full_name: string
  callsign: string
  hasVehicle: boolean
  /** Absent on lists that do not select it (shift leads). */
  volunteerStatus?: VolunteerStatus
}

export const NO_VEHICLE_KM_PLACEHOLDER = 'מתנדב ללא רכב'

/** Create-only: the lead may appear in the picker but cannot be assigned. */
export const SELF_ASSIGN_ON_CREATE_ERROR = 'לא ניתן לשבץ את יוצר האירוע כמתנדב.'

export function createIncludesSelfAssign(
  shiftLeadId: string,
  responders: { responder_id: string }[],
): boolean {
  return responders.some((row) => row.responder_id === shiftLeadId)
}

export function isSelfAssignDisabledInPicker(
  blockSelfAssign: boolean,
  currentUserId: string | undefined,
  personId: string,
): boolean {
  return Boolean(blockSelfAssign && currentUserId && personId === currentUserId)
}

export const PICKER_NEEDS_VEHICLE_NOTE =
  'צריך קודם מתנדב עם רכב, ולכן מוצגים כרגע רק מתנדבים עם רכב. אחריו אפשר לשבץ כל מתנדב.'

const VEHICLE_RESPONDER_STATUSES = new Set<VolunteerStatus>([
  'active_volunteer',
  'phone_training',
  'personal_vehicle_training',
])

/** Can come out with a car: active vehicle and מתנדב פעיל / חניכה טלפונית / חניכה ברכב פרטי. */
export function canBeVehicleResponder(person: AssignableUser): boolean {
  return (
    person.hasVehicle &&
    person.volunteerStatus != null &&
    VEHICLE_RESPONDER_STATUSES.has(person.volunteerStatus)
  )
}

/**
 * The event needs one responder who comes with a car; after that anyone can join.
 * Assignment order is not stored, so "first" means: no assigned responder can be
 * that car-holder yet. Removing the car-holder therefore puts the picker back on
 * car-holders only. A responder missing from the roster (deactivated since) counts
 * by the vehicle flag frozen on the draft.
 */
export function pickerNeedsVehicleResponder(
  responders: Pick<ResponderDraft, 'responder_id' | 'hasVehicle'>[],
  roster: AssignableUser[],
): boolean {
  const byId = new Map(roster.map((person) => [person.id, person]))
  return !responders.some((row) => {
    const person = byId.get(row.responder_id)
    return person ? canBeVehicleResponder(person) : row.hasVehicle
  })
}

/** Roster entries the picker may offer right now, before the search query. */
export function pickerCandidates(
  responders: Pick<ResponderDraft, 'responder_id' | 'hasVehicle'>[],
  roster: AssignableUser[],
): AssignableUser[] {
  const taken = new Set(responders.map((row) => row.responder_id))
  const needsVehicle = pickerNeedsVehicleResponder(responders, roster)
  return roster.filter(
    (person) => !taken.has(person.id) && (!needsVehicle || canBeVehicleResponder(person)),
  )
}

export function hasActiveVehicle(
  vehicles: { archived?: boolean | null }[] | null | undefined,
): boolean {
  return (vehicles ?? []).some((row) => !row.archived)
}

/**
 * Whether the KM field applies to this responder.
 *
 * Normally that is "owns an active vehicle". The exception is a responder who
 * already has a stored `total_km` and whose car was archived afterwards: the
 * field must stay live, or reloading the event drops the value and the next
 * save writes null over a real refund figure.
 */
export function leadKmApplies(hasActiveVehicle: boolean, storedKm: number | null): boolean {
  return hasActiveVehicle || storedKm != null
}

export type LiveResponderProfile = {
  id: string
  full_name: string
  callsign: string
  /** True when the profile currently has an active vehicle — not the KM gate. */
  hasVehicle: boolean
}

function typedKm(totalKm: string): number | null {
  const trimmed = totalKm.trim()
  if (!trimmed) return null
  const value = Number(trimmed)
  return Number.isFinite(value) ? value : null
}

/**
 * Copy name, callsign, and the KM gate from the profiles as they are now.
 *
 * Assignment used to freeze `hasVehicle` on the draft. A car added afterwards
 * left the lead on `מתנדב ללא רכב` and the fill list one vehicle short.
 * Typed km, times, and treated counts stay as the lead left them.
 */
export function applyLiveResponderProfiles(
  responders: ResponderDraft[],
  profiles: LiveResponderProfile[],
): ResponderDraft[] {
  if (responders.length === 0 || profiles.length === 0) return responders
  const byId = new Map(profiles.map((person) => [person.id, person]))
  let changed = false
  const next = responders.map((row) => {
    const person = byId.get(row.responder_id)
    if (!person) return row
    const hasVehicle = leadKmApplies(person.hasVehicle, typedKm(row.total_km))
    if (
      row.full_name === person.full_name &&
      row.callsign === person.callsign &&
      row.hasVehicle === hasVehicle
    ) {
      return row
    }
    changed = true
    return {
      ...row,
      full_name: person.full_name,
      callsign: person.callsign,
      hasVehicle,
    }
  })
  return changed ? next : responders
}

/**
 * A restored draft keeps what the lead typed, but name / callsign / vehicle
 * come from the event just loaded — not from the copy taken at assignment.
 */
export function keepLiveResponderIdentity(
  stashed: ResponderDraft[],
  live: ResponderDraft[],
): ResponderDraft[] {
  if (stashed.length === 0 || live.length === 0) return stashed
  const byId = new Map(live.map((row) => [row.responder_id, row]))
  let changed = false
  const next = stashed.map((row) => {
    const fresh = byId.get(row.responder_id)
    if (!fresh) return row
    if (
      row.full_name === fresh.full_name &&
      row.callsign === fresh.callsign &&
      row.hasVehicle === fresh.hasVehicle
    ) {
      return row
    }
    changed = true
    return {
      ...row,
      full_name: fresh.full_name,
      callsign: fresh.callsign,
      hasVehicle: fresh.hasVehicle,
    }
  })
  return changed ? next : stashed
}

/**
 * Normalize UI-only flags (like responder accordion `expanded`) and transient
 * server-time baseline fields so toggling a responder row open/closed never
 * triggers a bogus dirty state or autosave write.
 */
export function stripStoredTimeBaseline(draft: EventFormDraft): EventFormDraft {
  const { stored_start_time: _storedStart, stored_end_time: _storedEnd, ...rest } = draft
  return rest
}

export function eventDraftBaselineSnapshot(draft: EventFormDraft): string {
  const clean = stripStoredTimeBaseline(draft)
  return JSON.stringify({
    ...clean,
    responders: clean.responders.map((row) =>
      row.expanded ? { ...row, expanded: false } : row,
    ),
  })
}

/**
 * Snapshot of what is actually persisted on the `events` row. When `events.ended_at`
 * (or `events.started_at`) is NULL in the DB and `fetchEventForEdit` pre-filled
 * the input from a responder's timestamp, the baseline stays at the stored DB
 * value (`""`) so saving/autosaving persists the pre-filled time to `events`.
 */
export function eventServerBaselineSnapshot(draft: EventFormDraft): string {
  return eventDraftBaselineSnapshot({
    ...draft,
    start_time: draft.stored_start_time ?? draft.start_time,
    end_time: draft.stored_end_time ?? draft.end_time,
  })
}

/**
 * When the only change is a profile refresh and it does not make a typed km
 * newly saveable, the open form should not autosave.
 */
export function baselineAfterProfileRefresh(
  baselineJson: string,
  before: EventFormDraft,
  after: EventFormDraft,
): string | null {
  const kmBecameSaveable = after.responders.some((row) => {
    const prev = before.responders.find((item) => item.responder_id === row.responder_id)
    return Boolean(row.hasVehicle && !prev?.hasVehicle && row.total_km.trim())
  })
  if (kmBecameSaveable) return null
  if (eventDraftBaselineSnapshot(before) === baselineJson) {
    return eventDraftBaselineSnapshot(after)
  }
  if (JSON.stringify(before) === baselineJson) {
    return JSON.stringify(after)
  }
  return null
}

/** Lead `total_km` is never stored for a responder the KM field does not apply to. */
export function leadKmForSave(hasVehicle: boolean, totalKm: string): number | null {
  if (!hasVehicle) return null
  const trimmed = totalKm.trim()
  if (trimmed === '') return null
  return Number(trimmed)
}

export type TreatedDraft = { vehicle_kind_id: string; quantity: number }

export type ResponderDraft = {
  key: string
  assignmentId?: string
  responder_id: string
  full_name: string
  callsign: string
  /** HH:MM UI — stored as started_at on event_date */
  start_time: string
  /** HH:MM UI — stored as ended_at on event_date, or next day if end < start */
  end_time: string
  total_km: string
  emergency_means: boolean
  treated: TreatedDraft[]
  status: ParticipationStatus
  hasOwnedData: boolean
  expanded: boolean
  /** Whether the KM field applies — see `leadKmApplies`. */
  hasVehicle: boolean
}

/** אמצעים starts on for a newly assigned responder. */
export const NEW_RESPONDER_EMERGENCY_MEANS = true

/** Any lead-owned field the אחמ״ש typed or toggled, or responder-owned fill data. */
export function eventResponderHasFilledFields(row: Pick<
  ResponderDraft,
  | 'assignmentId'
  | 'total_km'
  | 'emergency_means'
  | 'treated'
  | 'hasOwnedData'
  | 'hasVehicle'
>): boolean {
  if (row.hasOwnedData) return true
  if (row.hasVehicle && row.total_km.trim()) return true
  // On a not-yet-saved assignment אמצעים is only the default, not entered data.
  if (row.emergency_means && row.assignmentId) return true
  return row.treated.some((item) => item.quantity > 0)
}

export function eventResponderRemoveConfirm(name: string): string {
  const trimmed = name.trim() || 'מתנדב'
  return `האם אתה בטוח שברצונך להסיר את ${trimmed}?`
}

/** `timestamp` / `time` / ISO → `HH:MM` for time inputs. */
export function toTimeInput(value: string | null | undefined): string {
  if (!value) return ''
  const timePart = value.includes('T') ? value.split('T')[1]! : value.includes(' ') ? value.split(' ')[1]! : value
  return timePart.slice(0, 5)
}

/** End clock earlier than start ⇒ overnight (end on event_date + 1). */
export function isOvernightEnd(startTime: string, endTime: string): boolean {
  if (!isCompleteTimeInput(startTime) || !isCompleteTimeInput(endTime)) return false
  return endTime < startTime
}

function addDaysYmd(ymd: string, days: number): string {
  const date = new Date(`${ymd}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** Wall-clock timestamp (no TZ) for Postgres `timestamp without time zone`. */
export function wallTimestamp(
  eventDate: string,
  timeHm: string,
  dayOffset = 0,
): string | null {
  const time = timeHm.trim()
  if (!time || !eventDate) return null
  // Reject partial / non-24h values from the digit-masked time field.
  if (!/^\d{2}:\d{2}(:\d{2})?$/.test(time)) return null
  const hour = Number(time.slice(0, 2))
  const minute = Number(time.slice(3, 5))
  if (hour > 23 || minute > 59) return null
  const normalized = time.length === 5 ? `${time}:00` : time.slice(0, 8)
  return `${addDaysYmd(eventDate, dayOffset)}T${normalized}`
}

export type EventFormDraft = {
  id?: string
  /** Used for the 7-day edit lock. Missing on creates / old stashes. */
  created_at?: string
  status: EventStatus
  event_date: string
  police_event_id: string
  district_id: string
  /** Legacy combined display; kept in sync from prefix + number. */
  patrol_callsign: string
  patrol_callsign_prefix: string
  patrol_callsign_number: string
  /** HH:MM UI — stored as events.started_at on event_date */
  start_time: string
  /** HH:MM UI — stored as events.ended_at on event_date, or next day if end < start */
  end_time: string
  /** Actual stored `events.started_at` HH:MM when `start_time` fell back to responder time. */
  stored_start_time?: string
  /** Actual stored `events.ended_at` HH:MM when `end_time` fell back to responder time. */
  stored_end_time?: string
  event_type_id: string
  road_id: string
  location: string
  location_place_id: string | null
  location_lat: number | null
  location_lng: number | null
  location_pin_source: LocationPinSource | null
  location_pinned_at: string | null
  location_pinned_by: string | null
  notes: string
  /** Optional short text when סוג אירוע is אחר. */
  event_type_detail: string
  /** Optional short station name when שלוחה is תחנה / אחר / משוכפל. */
  station: string
  is_cancelled: boolean
  /** נת״צ — event took place in a bus / public-transit lane. */
  bus_lane: boolean
  /** Optional short place of the נת״צ. Empty on older stashes. */
  bus_lane_location?: string
  /** Creator — not the last editor. Missing on older stashes. */
  shift_lead_id?: string
  shift_lead: { full_name: string; callsign: string }
  secondary_leads: SecondaryLead[]
  responders: ResponderDraft[]
}

export const CANCELLED_TREATED_BLOCK =
  'לא ניתן לסמן בוטל כל עוד רשומים רכבים שטופלו. נקו תחילה את הכמויות.'

export const CANCELLED_CLEAR_ADMIN_ONLY =
  'רק מנהל או אחמ״ש יכולים לבטל סימון בוטל.'

/** Admin, super_admin, and shift_lead may clear the cancelled flag. */
export function canClearEventCancelled(roles: readonly string[]): boolean {
  return (
    roles.includes('admin') ||
    roles.includes('super_admin') ||
    roles.includes('shift_lead')
  )
}

export function totalTreatedQuantity(
  responders: { treated: { quantity: number }[] }[],
): number {
  return responders.reduce(
    (sum, responder) =>
      sum + responder.treated.reduce((inner, row) => inner + row.quantity, 0),
    0,
  )
}

export function applyCancelledChange(input: {
  next: boolean
  current: boolean
  treatedTotal: number
  canClearCancelled: boolean
}): { ok: true; is_cancelled: boolean } | { ok: false; error: string } {
  const { next, current, treatedTotal, canClearCancelled } = input
  if (next === current) return { ok: true, is_cancelled: current }
  if (next && treatedTotal > 0) return { ok: false, error: CANCELLED_TREATED_BLOCK }
  if (!next && !canClearCancelled) return { ok: false, error: CANCELLED_CLEAR_ADMIN_ONLY }
  return { ok: true, is_cancelled: next }
}

export type EventFormErrors = Partial<
  Record<
    | 'event_date'
    | 'police_event_id'
    | 'district_id'
    | 'event_type_id'
    | 'road_id'
    | 'location'
    | 'patrol_callsign_number'
    | 'start_time'
    | 'end_time'
    | 'form',
    string
  >
>

export function validateCancelledSave(input: {
  is_cancelled: boolean
  treatedTotal: number
  canClearCancelled: boolean
  previousIsCancelled: boolean
}): EventFormErrors | null {
  const { is_cancelled, treatedTotal, canClearCancelled, previousIsCancelled } = input
  if (is_cancelled && treatedTotal > 0) {
    return { form: CANCELLED_TREATED_BLOCK }
  }
  if (previousIsCancelled && !is_cancelled && !canClearCancelled) {
    return { form: CANCELLED_CLEAR_ADMIN_ONLY }
  }
  return null
}

export type EventLookups = {
  districts: LookupOption[]
  eventTypes: LookupOption[]
  roads: LookupOption[]
  vehicleKinds: LookupOption[]
}

/** YYYY-MM-DD in Asia/Jerusalem. */
export function todayJerusalem(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/** `HH:mm` wall clock in Asia/Jerusalem. */
export function nowTimeJerusalem(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jerusalem',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    hourCycle: 'h23',
  }).formatToParts(now)
  const hour = parts.find((part) => part.type === 'hour')?.value ?? '00'
  const minute = parts.find((part) => part.type === 'minute')?.value ?? '00'
  return `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`
}

export const FUTURE_EVENT_DATE_TITLE = 'אירוע זה נוצר בתאריך עתידי'
export const FUTURE_EVENT_DATE_CONTINUE = 'להמשיך'
export const FUTURE_EVENT_DATE_BACK = 'חזרה לעריכה'

export function isFutureEventDate(
  eventDate: string,
  today: string = todayJerusalem(),
): boolean {
  return Boolean(eventDate) && eventDate > today
}

/** Prompt before persisting a date that is after today and not the last saved date. */
export function shouldConfirmFutureEventDate(input: {
  eventDate: string
  lastSavedDate: string
  today?: string
}): boolean {
  if (!isFutureEventDate(input.eventDate, input.today)) return false
  return input.eventDate !== input.lastSavedDate
}

export function emptyEventDraft(lead: {
  id?: string
  full_name: string
  callsign: string
}): EventFormDraft {
  return {
    status: 'draft',
    event_date: todayJerusalem(),
    police_event_id: '',
    district_id: '',
    patrol_callsign: '',
    patrol_callsign_prefix: '',
    patrol_callsign_number: '',
    start_time: nowTimeJerusalem(),
    end_time: '',
    event_type_id: '',
    road_id: '',
    location: '',
    location_place_id: null,
    location_lat: null,
    location_lng: null,
    location_pin_source: null,
    location_pinned_at: null,
    location_pinned_by: null,
    notes: '',
    event_type_detail: '',
    station: '',
    is_cancelled: false,
    bus_lane: false,
    bus_lane_location: '',
    shift_lead_id: lead.id,
    shift_lead: { full_name: lead.full_name, callsign: lead.callsign },
    secondary_leads: [],
    responders: [],
  }
}

/** New event with only the default date — no typed fields, pin, cancel, or responders. */
export function isAbandonedEmptyEventDraft(
  draft: EventFormDraft,
  initialEventDate: string,
  originalShiftLeadId?: string,
): boolean {
  if (draft.responders.length > 0) return false
  if (draft.is_cancelled) return false
  if (draft.event_date !== initialEventDate) return false
  if (draft.police_event_id.trim()) return false
  if (draft.district_id) return false
  if (draft.patrol_callsign.trim()) return false
  if ((draft.patrol_callsign_prefix ?? '').trim()) return false
  if ((draft.patrol_callsign_number ?? '').trim()) return false
  if ((draft.end_time ?? '').trim()) return false
  if (draft.event_type_id) return false
  if (draft.road_id) return false
  if (draft.location.trim()) return false
  if (draft.location_place_id) return false
  if (draft.location_lat != null || draft.location_lng != null) return false
  if (draft.notes.trim()) return false
  if (draft.event_type_detail.trim()) return false
  if ((draft.station ?? '').trim()) return false
  if (draft.bus_lane) return false
  if ((draft.bus_lane_location ?? '').trim()) return false
  if ((draft.secondary_leads ?? []).length > 0) return false
  const originalLead = originalShiftLeadId?.trim() ?? ''
  const currentLead = draft.shift_lead_id?.trim() ?? ''
  if (originalLead && currentLead && originalLead !== currentLead) return false
  return true
}

/**
 * The id to drop when leaving: only this lead's untouched empty insert (see
 * isAbandonedEmptyEventDraft). Anything typed, a changed date, another lead's
 * event, or a row that was never saved → null, so nothing is deleted.
 */
export function abandonedEmptyEventIdToDiscard(
  draft: EventFormDraft | null | undefined,
  initialEventDate: string,
  viewerId: string | undefined | null,
): string | null {
  if (!draft?.id || !viewerId) return null
  if (!isAbandonedEmptyEventDraft(draft, initialEventDate, viewerId)) return null
  if (isForeignShiftLeadEvent({ viewerId, shiftLeadId: draft.shift_lead_id })) return null
  return draft.id
}

/**
 * Reload / tab close while the cockpit is editing an untouched empty insert:
 * drop it. Not when the page may come back from the back/forward cache, and
 * not for an event that was only previewed.
 */
export function cockpitPageHideDiscardId(input: {
  variant: 'page' | 'cockpit'
  persisted: boolean
  previewing: boolean
  draft: EventFormDraft | null | undefined
  initialEventDate: string
  viewerId: string | undefined | null
}): string | null {
  if (input.variant !== 'cockpit' || input.persisted || input.previewing) return null
  return abandonedEmptyEventIdToDiscard(input.draft, input.initialEventDate, input.viewerId)
}

let abandonEmptyEventHandler: (() => Promise<boolean>) | null = null
let abandonEmptyEventPeek: (() => boolean) | null = null

export function registerAbandonedEmptyEventHandler(
  handler: (() => Promise<boolean>) | null,
  peek?: (() => boolean) | null,
) {
  abandonEmptyEventHandler = handler
  abandonEmptyEventPeek = handler ? (peek ?? null) : null
}

/** True when the mounted form has a real edit (including date-only) so it must not be reused or dropped. */
export function mountedEventIsKeptFromAbandon(): boolean {
  if (!abandonEmptyEventPeek) return false
  return !abandonEmptyEventPeek()
}

/** True only when a mounted form peek says this is still an untouched empty insert. */
export function mountedEventIsAbandonedEmpty(): boolean {
  return Boolean(abandonEmptyEventPeek?.())
}

/** Drop a never-touched new event when leaving the form (nav, back, cockpit switch). */
export async function discardAbandonedEmptyEventIfAny(): Promise<boolean> {
  return (await abandonEmptyEventHandler?.()) ?? false
}

async function fetchLookup(table: 'event_types' | 'roads' | 'vehicle_kinds') {
  const { data, error } = await supabase
    .from(table)
    .select('id, name')
    .eq('active', true)
    .order('sort_order', { ascending: true })
    .order('name', { ascending: true })
  if (error) throw new Error(error.message)
  const items = (data ?? []) as LookupOption[]
  return table === 'roads' ? sortByRoadName(items) : items
}

async function fetchDistrictLookup(): Promise<LookupOption[]> {
  const { data, error } = await supabase
    .from('districts')
    .select('id, name, code')
    .eq('active', true)
    .order('sort_order', { ascending: true })
    .order('name', { ascending: true })
  if (error) throw new Error(error.message)
  return districtsWithSystemFirst((data ?? []) as LookupOption[])
}

export async function fetchEventLookups(): Promise<EventLookups> {
  const [districts, eventTypes, roads, vehicleKinds] = await Promise.all([
    fetchDistrictLookup(),
    fetchLookup('event_types'),
    fetchLookup('roads'),
    fetchLookup('vehicle_kinds'),
  ])
  return { districts, eventTypes, roads, vehicleKinds }
}

export async function fetchShiftLeadUsers(): Promise<AssignableUser[]> {
  const { data, error } = await supabase.rpc('list_shift_lead_profiles')
  if (error) throw new Error(error.message)
  return ((data ?? []) as { id: string; full_name: string; callsign: string }[]).map((row) => ({
    id: row.id,
    full_name: row.full_name,
    callsign: row.callsign,
    hasVehicle: true,
  }))
}

export async function fetchAssignableUsers(): Promise<AssignableUser[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, callsign, volunteer_status, vehicles(id, archived)')
    .eq('active', true)
    .order('full_name', { ascending: true })
  if (error) throw new Error(error.message)
  return ((data ?? []) as {
    id: string
    full_name: string
    callsign: string
    volunteer_status: string | null
    vehicles: { id: string; archived: boolean | null }[] | null
  }[]).map((row) => ({
    id: row.id,
    full_name: row.full_name,
    callsign: row.callsign,
    hasVehicle: hasActiveVehicle(row.vehicles),
    volunteerStatus: parseVolunteerStatus(row.volunteer_status),
  }))
}

type LoadedResponder = {
  id: string
  responder_id: string
  started_at: string | null
  ended_at: string | null
  total_km: number | null
  emergency_means: boolean
  status: ParticipationStatus
  vehicle_plate: string | null
  odometer_start: number | null
  odometer_end: number | null
  route: string | null
  treatment_detail: string | null
  treatment_notes: string | null
  profile: {
    full_name: string
    callsign: string
    vehicles: { id: string; archived: boolean | null }[] | null
  } | null
  treated: { vehicle_kind_id: string; quantity: number }[]
}

/** PostgREST 42703 / PGRST204 when `events.bus_lane` has not been migrated yet. */
export function isMissingBusLaneColumn(error: {
  code?: string
  message?: string
} | null): boolean {
  const message = error?.message ?? ''
  return (
    error?.code === '42703' ||
    error?.code === 'PGRST204' ||
    /events\.bus_lane(?!_location)|column.*\bbus_lane\b(?!_location)/i.test(message)
  )
}

/** PostgREST 42703 / PGRST204 when `events.bus_lane_location` has not been migrated yet. */
export function isMissingBusLaneLocationColumn(error: {
  code?: string
  message?: string
} | null): boolean {
  const message = error?.message ?? ''
  return (
    error?.code === '42703' ||
    error?.code === 'PGRST204' ||
    /events\.bus_lane_location|column.*bus_lane_location/i.test(message)
  )
}

/** PostgREST 42703 / PGRST204 when `events.event_type_detail` has not been migrated yet. */
export function isMissingEventTypeDetailColumn(error: {
  code?: string
  message?: string
} | null): boolean {
  const message = error?.message ?? ''
  return (
    error?.code === '42703' ||
    error?.code === 'PGRST204' ||
    /events\.event_type_detail|column.*event_type_detail/i.test(message)
  )
}

/** PostgREST 42703 / PGRST204 when `events.station` has not been migrated yet. */
export function isMissingStationColumn(error: {
  code?: string
  message?: string
} | null): boolean {
  const message = error?.message ?? ''
  return (
    error?.code === '42703' ||
    error?.code === 'PGRST204' ||
    /events\.station|column.*station/i.test(message)
  )
}

export function isMissingEventCallsignTimeColumns(error: {
  code?: string
  message?: string
} | null): boolean {
  const message = error?.message ?? ''
  return (
    error?.code === '42703' ||
    error?.code === 'PGRST204' ||
    /patrol_callsign_prefix|patrol_callsign_number|events\.started_at|events\.ended_at/i.test(
      message,
    )
  )
}

function isMissingOptionalEventColumn(error: {
  code?: string
  message?: string
} | null): boolean {
  return (
    isMissingBusLaneColumn(error) ||
    isMissingBusLaneLocationColumn(error) ||
    isMissingEventTypeDetailColumn(error) ||
    isMissingStationColumn(error) ||
    isMissingEventCallsignTimeColumns(error)
  )
}

function stripOptionalEventColumnsFromSelect(select: string): string {
  return select
    .replace(', event_type_detail', '')
    .replace(/\n  event_type_detail,/, '')
    .replace(', station', '')
    .replace(/\n  station,/, '')
    .replace(', bus_lane_location', '')
    .replace(/\n  bus_lane_location,/, '')
    .replace(', bus_lane', '')
    .replace(/\n  bus_lane,/, '')
    .replace(
      ', patrol_callsign_prefix, patrol_callsign_number, started_at, ended_at',
      '',
    )
}

function stripOptionalEventColumnsFromPayload<T extends Record<string, unknown>>(
  payload: T,
): Omit<
  T,
  | 'bus_lane'
  | 'bus_lane_location'
  | 'event_type_detail'
  | 'station'
  | 'patrol_callsign_prefix'
  | 'patrol_callsign_number'
  | 'started_at'
  | 'ended_at'
> {
  const {
    bus_lane: _busLane,
    bus_lane_location: _busLaneLocation,
    event_type_detail: _detail,
    station: _station,
    patrol_callsign_prefix: _prefix,
    patrol_callsign_number: _number,
    started_at: _started,
    ended_at: _ended,
    ...rest
  } = payload
  return rest
}

const EVENT_EDIT_SELECT = `
      id, status, created_at, event_date, police_event_id, district_id, patrol_callsign,
      patrol_callsign_prefix, patrol_callsign_number, started_at, ended_at,
      event_type_id, road_id, location, location_place_id, location_lat, location_lng,
      location_pin_source, location_pinned_at, location_pinned_by,
      notes, event_type_detail, station, is_cancelled, bus_lane, bus_lane_location, shift_lead_id,
      shift_lead:profiles!events_shift_lead_id_fkey(full_name, callsign),
      ${EVENT_SECONDARY_LEADS_EMBED},
      responders:event_responders(
        id, responder_id, started_at, ended_at, total_km, emergency_means, status,
        vehicle_plate, odometer_start, odometer_end, route,
        treatment_detail, treatment_notes,
        profile:profiles(full_name, callsign, vehicles(id, archived)),
        treated:event_treated_vehicles(vehicle_kind_id, quantity)
      )
    `

const EVENT_EDIT_SELECT_NO_OPTIONAL = stripOptionalEventColumnsFromSelect(EVENT_EDIT_SELECT)

export async function fetchEventForEdit(eventId: string): Promise<EventFormDraft | null> {
  let { data, error } = await supabase
    .from('events')
    .select(EVENT_EDIT_SELECT)
    .eq('id', eventId)
    .maybeSingle()

  if (error && isMissingOptionalEventColumn(error)) {
    const retry = await supabase
      .from('events')
      .select(EVENT_EDIT_SELECT_NO_OPTIONAL)
      .eq('id', eventId)
      .maybeSingle()
    data = retry.data as typeof data
    error = retry.error
  }

  if (error) throw new Error(error.message)
  if (!data) return null

  const row = data as unknown as {
    id: string
    status: EventStatus
    created_at?: string | null
    event_date: string
    police_event_id: string | null
    district_id: string | null
    patrol_callsign: string | null
    patrol_callsign_prefix?: string | null
    patrol_callsign_number?: string | null
    started_at?: string | null
    ended_at?: string | null
    event_type_id: string | null
    road_id: string | null
    location: string | null
    location_place_id: string | null
    location_lat: number | null
    location_lng: number | null
    location_pin_source: LocationPinSource | null
    location_pinned_at: string | null
    location_pinned_by: string | null
    notes: string | null
    event_type_detail: string | null
    station: string | null
    is_cancelled: boolean
    bus_lane: boolean
    bus_lane_location?: string | null
    shift_lead_id: string | null
    shift_lead: { full_name: string; callsign: string } | null
    secondary_leads?: unknown
    responders: LoadedResponder[]
  }

  const callsign = resolvePatrolCallsign({
    prefix: row.patrol_callsign_prefix,
    number: row.patrol_callsign_number,
    legacy: row.patrol_callsign,
  })
  const responderStarts = (row.responders ?? [])
    .map((item) => toTimeInput(item.started_at))
    .filter(Boolean)
    .sort()
  const responderEnds = (row.responders ?? [])
    .map((item) => toTimeInput(item.ended_at))
    .filter(Boolean)
    .sort()

  const storedStartTime = toTimeInput(row.started_at)
  const storedEndTime = toTimeInput(row.ended_at)
  const startTime = storedStartTime || responderStarts[0] || nowTimeJerusalem()
  const endTime = storedEndTime || responderEnds[responderEnds.length - 1] || ''

  return {
    id: row.id,
    created_at: row.created_at ?? undefined,
    status: row.status,
    event_date: row.event_date,
    police_event_id: row.police_event_id ?? '',
    district_id: row.district_id ?? '',
    patrol_callsign: formatPatrolCallsign(callsign.prefix, callsign.number) || row.patrol_callsign || '',
    patrol_callsign_prefix: callsign.prefix,
    patrol_callsign_number: callsign.number,
    start_time: startTime,
    end_time: endTime,
    ...(storedStartTime === '' && responderStarts[0] ? { stored_start_time: '' } : {}),
    ...(storedEndTime !== endTime ? { stored_end_time: storedEndTime } : {}),
    event_type_id: row.event_type_id ?? '',
    road_id: row.road_id ?? '',
    location: row.location ?? '',
    location_place_id: row.location_place_id ?? null,
    location_lat: row.location_lat ?? null,
    location_lng: row.location_lng ?? null,
    location_pin_source: row.location_pin_source ?? null,
    location_pinned_at: row.location_pinned_at ?? null,
    location_pinned_by: row.location_pinned_by ?? null,
    notes: row.notes ?? '',
    event_type_detail: row.event_type_detail ?? '',
    station: row.station ?? '',
    is_cancelled: row.is_cancelled ?? false,
    bus_lane: row.bus_lane ?? false,
    bus_lane_location: row.bus_lane_location ?? '',
    shift_lead_id: row.shift_lead_id ?? undefined,
    shift_lead: row.shift_lead ?? { full_name: '—', callsign: '—' },
    secondary_leads: mapSecondaryLeadRows(row.secondary_leads),
    responders: (row.responders ?? []).map((responder) => {
      // Keeps a stored KM editable even if the responder's car was archived
      // after the fact — otherwise the reload drops it and the save wipes it.
      const hasVehicle = leadKmApplies(
        hasActiveVehicle(responder.profile?.vehicles),
        responder.total_km,
      )
      return {
        key: responder.id,
        assignmentId: responder.id,
        responder_id: responder.responder_id,
        full_name: responder.profile?.full_name ?? 'מתנדב',
        callsign: responder.profile?.callsign ?? '—',
        start_time: toTimeInput(responder.started_at),
        end_time: toTimeInput(responder.ended_at),
        total_km: hasVehicle && responder.total_km != null ? String(responder.total_km) : '',
        emergency_means: responder.emergency_means,
        treated: (responder.treated ?? []).map((item) => ({
          vehicle_kind_id: item.vehicle_kind_id,
          quantity: item.quantity,
        })),
        status: responder.status,
        hasOwnedData: Boolean(
          responder.vehicle_plate ||
            responder.odometer_start != null ||
            responder.odometer_end != null ||
            responder.route ||
            responder.treatment_detail ||
            responder.treatment_notes,
        ),
        expanded: false,
        hasVehicle,
      }
    }),
  }
}

/** Cockpit: missing תאריך / כביש / סוג אירוע — persisted, but not a “real” event yet. */
export const COCKPIT_IDENTITY_DRAFT_WARNING = 'האירוע בטיוטה'

export const POLICE_EVENT_ID_DUPLICATE_ERROR =
  'כבר קיים אירוע עם המספר הזה באותו תאריך.'

const EVENT_PERSIST_FAILED = 'שמירת האירוע נכשלה. בדקו את החיבור ונסו שוב.'

export function isPoliceEventIdDuplicatePersistError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false
  const message = error.message ?? ''
  if (message.includes(POLICE_EVENT_ID_DUPLICATE_ERROR)) return true
  // The same-day trigger raises unique_violation (23505). events has no
  // other unique constraint besides the primary key.
  return error.code === '23505'
}

export function eventPersistFailure(error: {
  code?: string
  message?: string
} | null | undefined): { error: string; fieldErrors?: EventFormErrors } {
  if (isPoliceEventIdDuplicatePersistError(error)) {
    return {
      error: POLICE_EVENT_ID_DUPLICATE_ERROR,
      fieldErrors: { police_event_id: POLICE_EVENT_ID_DUPLICATE_ERROR },
    }
  }
  const message = error?.message ?? ''
  if (message.includes(EVENT_DONE_NEEDS_KM_ERROR)) {
    return { error: EVENT_DONE_NEEDS_KM_ERROR }
  }
  if (message.includes(EVENT_DONE_NEEDS_END_ERROR)) {
    return { error: EVENT_DONE_NEEDS_END_ERROR }
  }
  if (message.includes(LEAD_AS_RESPONDER_ERROR)) {
    return { error: LEAD_AS_RESPONDER_ERROR }
  }
  return { error: EVENT_PERSIST_FAILED }
}

/**
 * `guard_event_done_requirements` reads assigned `total_km` already in the
 * database. The event row is written before `syncResponders`, so a derived
 * `done` must wait — otherwise filling the last KM 400s and the generic
 * toast pretends it was a network error.
 */
export function eventStatusForRowWriteBeforeResponders(
  derived: EventStatus,
): EventStatus {
  return derived === 'done' ? 'partial' : derived
}

type EventIdentityGap = 'date' | 'type' | 'road' | 'location'

const IDENTITY_CAPTION: Record<Exclude<EventIdentityGap, 'location'>, string> = {
  date: 'תאריך',
  type: 'סוג',
  road: 'כביש',
}

const IDENTITY_TOAST: Record<EventIdentityGap, string> = {
  date: 'תאריך',
  type: 'סוג אירוע',
  road: 'כביש',
  location: 'מיקום',
}

function joinHebrewList(items: string[]): string {
  if (items.length === 0) return ''
  if (items.length === 1) return items[0]!
  if (items.length === 2) return `${items[0]} ו${items[1]}`
  return `${items.slice(0, -1).join(', ')} ו${items[items.length - 1]}`
}

export function missingEventIdentityGaps(draft: {
  event_date: string
  event_type_id: string
  road_id: string
}): Exclude<EventIdentityGap, 'location'>[] {
  const missing: Exclude<EventIdentityGap, 'location'>[] = []
  if (!draft.event_date.trim()) missing.push('date')
  if (!draft.event_type_id.trim()) missing.push('type')
  if (!draft.road_id.trim()) missing.push('road')
  return missing
}

export function eventLacksRequiredIdentity(draft: {
  event_date: string
  event_type_id: string
  road_id: string
}): boolean {
  return missingEventIdentityGaps(draft).length > 0
}

/** Red cockpit caption: name what is still missing of תאריך / סוג / כביש. */
export function cockpitIdentityDraftWarning(draft: {
  event_date: string
  event_type_id: string
  road_id: string
}): string | null {
  const missing = missingEventIdentityGaps(draft).map((key) => IDENTITY_CAPTION[key])
  if (missing.length === 0) return null
  if (missing.length === 3) return COCKPIT_IDENTITY_DRAFT_WARNING
  if (missing.length === 1) return `חסר ${missing[0]}`
  return `חסרים ${joinHebrewList(missing)}`
}

/**
 * Field names behind a `validateEventMinimum` result, in form order.
 *
 * Every message that tells a lead what is blocking the save goes through here.
 * The hint under the button used to carry its own hand-written list, which
 * omitted אוק - מס — so the lead filled exactly what the hint asked for, pressed
 * save, and got refused on a field the hint never named.
 */
export function blockingMinimumFieldNames(errors: EventFormErrors): string[] {
  const missing: string[] = []
  if (errors.event_date) missing.push(IDENTITY_TOAST.date)
  if (errors.event_type_id) missing.push(IDENTITY_TOAST.type)
  if (errors.road_id) missing.push(IDENTITY_TOAST.road)
  if (errors.location) missing.push(IDENTITY_TOAST.location)
  if (errors.patrol_callsign_number) missing.push(PATROL_CALLSIGN_NUMBER_LABEL)
  return missing
}

/** Standalone create toast: list only the fields that actually blocked persist. */
export function eventCreateBlockedMessage(errors: EventFormErrors): string {
  const missing = blockingMinimumFieldNames(errors)
  const fields =
    missing.length > 0
      ? joinHebrewList(missing)
      : joinHebrewList([IDENTITY_TOAST.date, IDENTITY_TOAST.type, IDENTITY_TOAST.road])
  return `יש למלא ${fields} כדי ליצור אירוע.`
}

/**
 * Hint under the save button — the same fields the toast would name.
 *
 * `creating` covers the first save of a brand-new event, where the sentence
 * ends with the reason the fields are needed.
 */
export function eventMinimumHint(errors: EventFormErrors, creating: boolean): string {
  const fields = joinHebrewList(blockingMinimumFieldNames(errors))
  if (!fields) return ''
  return creating ? `יש למלא ${fields} כדי ליצור את האירוע.` : `יש למלא ${fields}.`
}

export type SameDayPoliceEventRow = {
  id: string
  event_date: string
  police_event_id: string | null
  is_cancelled?: boolean
  shift_lead_id?: string | null
  /** Missing means a regular event. */
  origin?: JointEventOrigin
}

/** Own same-day מספר אירוע after a create whose response never came back. */
export function ownResumableEventId(input: {
  currentEventId?: string | null
  viewerLeadId: string
  existing: Array<{
    id: string
    shift_lead_id?: string | null
    is_cancelled?: boolean
  }>
}): string | null {
  if (input.currentEventId) return null
  const mine = input.existing.filter(
    (row) => !row.is_cancelled && row.shift_lead_id === input.viewerLeadId,
  )
  return mine.length === 1 ? mine[0]!.id : null
}

/** Keep the form on the row that landed when the client saw a failed create. */
export function attachEventIdAfterFailedSave<T extends { id?: string }>(
  draft: T,
  eventId?: string | null,
): T {
  if (!eventId || draft.id) return draft
  return { ...draft, id: eventId }
}

export function sameDayPoliceEventIdCollides(input: {
  eventDate: string
  policeEventId: string
  currentEventId?: string | null
  existing: SameDayPoliceEventRow[]
}): boolean {
  const policeId = policeEventIdKey(input.policeEventId)
  const date = input.eventDate.trim()
  if (!policeId || !date) return false
  return input.existing.some((row) => {
    if (row.is_cancelled) return false
    if (input.currentEventId && row.id === input.currentEventId) return false
    if (row.event_date.trim() !== date) return false
    return policeEventIdKey(row.police_event_id ?? '') === policeId
  })
}

export function policeEventIdForCockpitSave(input: {
  typed: string
  lastSaved: string
  collides: boolean
}): string {
  if (!input.collides) return policeEventIdKey(input.typed)
  if (policeEventIdKey(input.lastSaved) === policeEventIdKey(input.typed)) return ''
  return policeEventIdKey(input.lastSaved)
}

export type PoliceEventIdSaveAction =
  | { kind: 'proceed' }
  /** Cockpit only: fold this save into the lead's existing same-day row. */
  | { kind: 'resume'; eventId: string }
  /** Cockpit only: keep the partial save alive without the colliding number. */
  | { kind: 'strip'; policeEventId: string }
  | { kind: 'block' }
  /** A manual and a shift event would share the number: ask before saving. */
  | { kind: 'confirm_joint' }

export function toJointEventRow(row: SameDayPoliceEventRow): JointEventRow {
  return {
    id: row.id,
    event_date: row.event_date,
    police_event_id: row.police_event_id,
    is_cancelled: row.is_cancelled,
    origin: row.origin ?? 'manual',
  }
}

/**
 * What to do with a מספר אירוע that already exists on the same date.
 *
 * The cockpit saves continuously, so it resumes or strips rather than stopping
 * the lead mid-entry. The full form has an explicit save, so it blocks and
 * shows the field error — that check used to run in the cockpit only, which let
 * the main form create a second event with the same number on one date.
 */
export function policeEventIdSaveAction(input: {
  variant: 'cockpit' | 'full'
  eventDate: string
  policeEventId: string
  currentEventId?: string | null
  viewerLeadId: string
  lastSavedPoliceEventId: string
  existing: SameDayPoliceEventRow[]
  /** Origin of the event being saved. Missing means a regular event. */
  origin?: JointEventOrigin
}): PoliceEventIdSaveAction {
  if (!input.policeEventId.trim()) return { kind: 'proceed' }
  const origin = input.origin ?? 'manual'
  const rows = input.existing.map(toJointEventRow)

  if (input.variant === 'cockpit') {
    const ownId = ownResumableEventId({
      currentEventId: input.currentEventId,
      viewerLeadId: input.viewerLeadId,
      existing: input.existing.filter((row) => (row.origin ?? 'manual') === origin),
    })
    if (ownId) return { kind: 'resume', eventId: ownId }
  }

  const decision = jointSaveDecision({
    eventDate: input.eventDate,
    policeEventId: input.policeEventId,
    origin,
    currentEventId: input.currentEventId,
    existing: rows,
  })
  if (decision === 'free') return { kind: 'proceed' }
  if (decision === 'confirm') return { kind: 'confirm_joint' }

  if (input.variant === 'full') return { kind: 'block' }
  return {
    kind: 'strip',
    policeEventId: policeEventIdForCockpitSave({
      typed: input.policeEventId,
      lastSaved: input.lastSavedPoliceEventId,
      collides: true,
    }),
  }
}

export const UNIT_EVENT_BUTTON_LABEL = 'אירוע יחידתי'
export const UNIT_EVENT_TIP = 'אירוע פנימי ללא מספר אירוע משטרתי. האירוע יקבל מזהה ייחודי ליחידה'
export const UNIT_EVENT_ID_LABEL = 'מזהה יחידתי'
export const UNIT_EVENT_ISSUE_ERROR = 'לא ניתן היה להנפיק מזהה יחידתי. בדקו את החיבור ונסו שוב.'

/** אירוע יחידתי: a fresh unit ID for the caller. The event claims it on its next save. */
export async function issueUnitEventId(): Promise<string> {
  const { data, error } = await supabase.rpc('issue_unit_event_id')
  if (error || typeof data !== 'string') throw new Error(error?.message ?? 'unit_event_id_failed')
  return data
}

/** Same-day rows with this number from every origin, read past RLS by a definer RPC. */
export async function fetchSameDayPoliceEventIdRows(input: {
  eventDate: string
  policeEventId: string
}): Promise<SameDayPoliceEventRow[]> {
  const policeId = policeEventIdKey(input.policeEventId)
  const eventDate = input.eventDate.trim()
  if (!policeId || !eventDate) return []
  const { data, error } = await supabase.rpc('same_day_police_event_rows', {
    p_event_date: eventDate,
    p_police_event_id: policeId,
  })
  if (error) throw new Error(error.message)
  return (data ?? []) as SameDayPoliceEventRow[]
}

/** Own resumable row among regular events only: saveEventForm never writes a shift event. */
async function lookupOwnResumableEventId(input: {
  eventDate: string
  policeEventId: string
  viewerLeadId: string
  currentEventId?: string | null
}): Promise<string | null> {
  try {
    const existing = await fetchSameDayPoliceEventIdRows(input)
    return ownResumableEventId({
      currentEventId: input.currentEventId,
      viewerLeadId: input.viewerLeadId,
      existing: existing.filter((row) => row.origin === 'manual'),
    })
  } catch {
    return null
  }
}

export async function cockpitPoliceEventIdCollides(
  input: {
    eventDate: string
    policeEventId: string
    currentEventId?: string | null
  },
  loadRows: (query: {
    eventDate: string
    policeEventId: string
  }) => Promise<SameDayPoliceEventRow[]> = fetchSameDayPoliceEventIdRows,
): Promise<boolean> {
  const policeId = policeEventIdKey(input.policeEventId)
  if (!policeId || !input.eventDate.trim()) return false
  const existing = await loadRows({
    eventDate: input.eventDate,
    policeEventId: policeId,
  })
  return sameDayPoliceEventIdCollides({ ...input, existing })
}

/** Minimum for an explicit save: date + event type (+ location for Places).
 *  או״ק, כביש, and מספר אירוע may be empty. A responder can be attached before
 *  סוג אירוע and מספר אירוע; the event stays hidden until those, plus או״ק and כביש, are filled. */
export function validateEventMinimum(
  draft: EventFormDraft,
  districts: LookupOption[] = [],
  roads: LookupOption[] = [],
): EventFormErrors {
  const errors: EventFormErrors = {}
  if (!draft.event_date) errors.event_date = 'יש לבחור תאריך.'
  if (!draft.event_type_id) errors.event_type_id = 'יש לבחור סוג אירוע.'
  if (
    needsPlacesLocation(districts, draft.district_id, roads, draft.road_id) &&
    !draft.location.trim()
  ) {
    errors.location = LOCATION_REQUIRED_ERROR
  }
  return errors
}

export function hasEventMinimum(
  draft: EventFormDraft,
  districts: LookupOption[] = [],
  roads: LookupOption[] = [],
): boolean {
  return Object.keys(validateEventMinimum(draft, districts, roads)).length === 0
}

/**
 * A shift lead may attach a כונן before סוג אירוע and מספר אירוע.
 * The row still needs a date so the assignment can be saved.
 */
export function canAssignResponder(draft: { event_date: string }): boolean {
  return Boolean(draft.event_date.trim())
}

export function canPersistEventDraft(
  draft: EventFormDraft,
  districts: LookupOption[] = [],
  options?: { allowPartial?: boolean; roads?: LookupOption[] },
): EventFormErrors {
  if (options?.allowPartial) {
    return draft.event_date ? {} : { event_date: 'יש לבחור תאריך.' }
  }
  return validateEventMinimum(draft, districts, options?.roads)
}

export function eventForeignIds(
  draft: EventFormDraft,
  options?: { allowPartial?: boolean },
): {
  event_type_id: string | null
  road_id: string | null
  district_id: string | null
} {
  const allowPartial = Boolean(options?.allowPartial)
  return {
    event_type_id: draft.event_type_id || (allowPartial ? null : draft.event_type_id),
    // Blank כביש must be null. An empty string is not a uuid and the insert 400s.
    road_id: draft.road_id.trim() || null,
    district_id: draft.district_id || null,
  }
}

/** Persist location text plus the canonical map pin. */
export function buildLocationPayload(draft: EventFormDraft): {
  location: string | null
  location_place_id: string | null
  location_lat: number | null
  location_lng: number | null
  location_pin_source: LocationPinSource | null
  location_pinned_at: string | null
  location_pinned_by: string | null
} {
  const location = draft.location.trim() || null
  const locked = locationPinIsLocked(draft.location_pin_source)
  const hasCoords = draft.location_lat != null && draft.location_lng != null

  if (!location && !locked) {
    return {
      location: null,
      location_place_id: null,
      location_lat: null,
      location_lng: null,
      ...emptyLocationPinMeta(),
    }
  }

  if (locked && hasCoords) {
    return {
      location,
      location_place_id: null,
      location_lat: draft.location_lat,
      location_lng: draft.location_lng,
      location_pin_source: draft.location_pin_source,
      location_pinned_at: draft.location_pinned_at,
      location_pinned_by: draft.location_pinned_by,
    }
  }

  const hasPlace = Boolean(draft.location_place_id) && hasCoords
  if (hasPlace) {
    return {
      location,
      location_place_id: draft.location_place_id,
      location_lat: draft.location_lat,
      location_lng: draft.location_lng,
      location_pin_source: 'places',
      location_pinned_at: null,
      location_pinned_by: null,
    }
  }

  if (draft.location_pin_source === 'geocode' && hasCoords) {
    return {
      location,
      location_place_id: null,
      location_lat: draft.location_lat,
      location_lng: draft.location_lng,
      location_pin_source: 'geocode',
      location_pinned_at: null,
      location_pinned_by: null,
    }
  }

  return {
    location,
    location_place_id: null,
    location_lat: null,
    location_lng: null,
    ...emptyLocationPinMeta(),
  }
}

/**
 * Derive stored event status from current assignments.
 * Adding a new pending responder after `done` must reopen to `partial` —
 * never freeze the previous status. `done` also requires event end + every lead KM.
 * A cancelled event with nobody assigned is `done` once the lead has set שעת סיום
 * (the same end-time half of that rule). KM does not apply with no responders.
 * A normal event with nobody assigned stays `draft`.
 */
export function deriveEventStatus(draft: EventFormDraft): EventStatus {
  if (draft.responders.length === 0) {
    if (draft.is_cancelled && Boolean(draft.end_time?.trim())) return 'done'
    return 'draft'
  }
  return deriveStoredEventStatus({
    endedAt: draft.end_time,
    responders: draft.responders.map((row) => {
      const km = leadKmForSave(row.hasVehicle, row.total_km)
      return {
        status: row.status,
        totalKm: km != null && !Number.isNaN(km) ? km : null,
        kmApplicable: row.hasVehicle,
      }
    }),
  })
}

/** Attach DB assignment ids after insert so the next save updates instead of re-inserting. */
export function mergeAssignmentIds(
  responders: ResponderDraft[],
  byResponderId: Record<string, string>,
): ResponderDraft[] {
  return responders.map((row) => {
    const assignmentId = row.assignmentId ?? byResponderId[row.responder_id]
    return assignmentId ? { ...row, assignmentId } : row
  })
}

export type PersistColumnValue = string | number | boolean | null

/**
 * Columns a save is allowed to write. Compared against the last confirmed
 * draft so a kilometer edit cannot null location, notes, or any other
 * column the form did not change — including columns this screen never loaded.
 */
export function eventPersistColumns(input: {
  draft: EventFormDraft
  shiftLeadId: string
  districts: LookupOption[]
  roads?: LookupOption[]
  eventTypes?: LookupOption[]
  allowPartial?: boolean
  locationPayload?: ReturnType<typeof buildLocationPayload>
}): Record<string, PersistColumnValue> {
  const draft = input.draft
  const allowPartial = Boolean(input.allowPartial)
  const locationPayload = input.locationPayload ?? buildLocationPayload(draft)
  const foreignIds = eventForeignIds(draft, { allowPartial })
  const mainLeadId = draft.shift_lead_id?.trim() || input.shiftLeadId
  const startTime = draft.start_time ?? ''
  const endTime = draft.end_time ?? ''
  const overnight = isOvernightEnd(startTime, endTime)
  const callsignPrefix =
    patrolCallsignPrefixForInput(draft.patrol_callsign_prefix ?? '').trim() || null
  const callsignNumber = patrolCallsignNumberForInput(draft.patrol_callsign_number ?? '') || null
  const columns: Record<string, PersistColumnValue> = {
    event_date: draft.event_date,
    police_event_id: policeEventIdForInput(draft.police_event_id ?? '') || null,
    district_id: foreignIds.district_id,
    patrol_callsign: formatPatrolCallsign(callsignPrefix ?? '', callsignNumber ?? '') || null,
    patrol_callsign_prefix: callsignPrefix,
    patrol_callsign_number: callsignNumber,
    started_at: wallTimestamp(draft.event_date, startTime, 0),
    ended_at: wallTimestamp(draft.event_date, endTime, overnight ? 1 : 0),
    event_type_id: foreignIds.event_type_id,
    road_id: foreignIds.road_id,
    location: locationPayload.location,
    location_place_id: locationPayload.location_place_id,
    location_lat: locationPayload.location_lat,
    location_lng: locationPayload.location_lng,
    location_pin_source: locationPayload.location_pin_source,
    location_pinned_at: locationPayload.location_pinned_at,
    location_pinned_by: locationPayload.location_pinned_by,
    notes: (draft.notes ?? '').trim() || null,
    event_type_detail: eventTypeDetailForSave({
      eventTypeId: draft.event_type_id,
      eventTypes: input.eventTypes ?? [],
      detail: draft.event_type_detail ?? '',
    }),
    station: stationForSave({
      districtId: draft.district_id,
      districts: input.districts,
      station: draft.station ?? '',
    }),
    is_cancelled: Boolean(draft.is_cancelled),
    bus_lane: Boolean(draft.bus_lane),
    bus_lane_location: busLaneLocationForSave(draft.bus_lane_location),
    status: eventStatusForRowWriteBeforeResponders(deriveEventStatus(draft)),
  }
  if (draft.shift_lead_id) columns.shift_lead_id = mainLeadId
  return columns
}

/** Keys whose stored value changed. Equal blanks stay omitted so they cannot null the row. */
export function changedPersistColumns(
  previous: Record<string, PersistColumnValue>,
  next: Record<string, PersistColumnValue>,
): Record<string, PersistColumnValue> {
  const patch: Record<string, PersistColumnValue> = {}
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)])
  for (const key of keys) {
    const before = previous[key] ?? null
    const after = next[key] ?? null
    if (Object.is(before, after)) continue
    patch[key] = after
  }
  return patch
}

function treatedVehicleKey(rows: TreatedDraft[]): string {
  return rows
    .filter((row) => row.quantity > 0)
    .map((row) => `${row.vehicle_kind_id}:${row.quantity}`)
    .sort()
    .join('|')
}

/** False when the form did not change counts — do not delete the stored rows. */
export function shouldRewriteTreatedVehicles(
  previous: TreatedDraft[] | null,
  next: TreatedDraft[],
): boolean {
  const nextKey = treatedVehicleKey(next)
  if (!previous) return nextKey.length > 0
  return treatedVehicleKey(previous) !== nextKey
}

export function responderLeadPatch(input: {
  previous: ResponderDraft | null
  next: ResponderDraft
  startedAt: string | null
  endedAt: string | null
  previousStartedAt: string | null
  previousEndedAt: string | null
}): Record<string, PersistColumnValue> {
  const km = leadKmForSave(input.next.hasVehicle, input.next.total_km)
  const safeKm = km != null && Number.isNaN(km) ? null : km
  if (!input.previous) {
    return {
      started_at: input.startedAt,
      ...(input.endedAt ? { ended_at: input.endedAt } : {}),
      total_km: safeKm,
      emergency_means: input.next.emergency_means,
    }
  }
  const previousKm = leadKmForSave(input.previous.hasVehicle, input.previous.total_km)
  const safePreviousKm = previousKm != null && Number.isNaN(previousKm) ? null : previousKm
  const patch: Record<string, PersistColumnValue> = {}
  if (!Object.is(safePreviousKm, safeKm)) patch.total_km = safeKm
  if (input.previous.emergency_means !== input.next.emergency_means) {
    patch.emergency_means = input.next.emergency_means
  }
  if (!Object.is(input.previousStartedAt, input.startedAt)) patch.started_at = input.startedAt
  if (input.endedAt && !Object.is(input.previousEndedAt, input.endedAt)) {
    patch.ended_at = input.endedAt
  }
  return patch
}

export function secondaryLeadsUnchanged(
  previous: SecondaryLead[] | null | undefined,
  next: SecondaryLead[],
): boolean {
  const key = (rows: SecondaryLead[]) =>
    rows
      .map((row) => `${row.user_id}:${row.locked ? 1 : 0}`)
      .sort()
      .join('|')
  if (!previous) return next.length === 0
  return key(previous) === key(next)
}

const LOCKED_KM_SAVE_ERROR = 'שמירת האירוע נכשלה. בדקו את החיבור ונסו שוב.'

/**
 * Age-locked screen only. Writes null `total_km` values and nothing else.
 * Callers must pass `lockedLeadKmWrites` so a filled number, a volunteer
 * without a car, and every other field never reach the database.
 */
export async function saveLockedEventLeadKm(
  writes: readonly LockedLeadKmWrite[],
  options?: { cancelled?: boolean },
): Promise<{ ok: true } | { ok: false; error: string }> {
  for (const write of writes) {
    const { error } = await supabase.rpc('set_locked_event_lead_km', {
      p_event_responder_id: write.assignmentId,
      p_total_km: write.totalKm,
    })
    if (error) return { ok: false, error: LOCKED_KM_SAVE_ERROR }
  }
  if (writes.length > 0 && !options?.cancelled) {
    void notifyFillReady({
      eventResponderIds: writes.map((write) => write.assignmentId),
    }).catch(() => {})
  }
  return { ok: true }
}

export async function saveEventForm(input: {
  draft: EventFormDraft
  shiftLeadId: string
  viewerId?: string
  /** When `super_admin` is present, assigned-as-responder edit block is skipped. */
  roles?: readonly string[]
  vehicleKinds: LookupOption[]
  districts: LookupOption[]
  roads?: LookupOption[]
  eventTypes?: LookupOption[]
  canClearCancelled: boolean
  previousIsCancelled: boolean
  allowPartial?: boolean
  /** Create session (including cockpit). Rejects a tampered self-assign. */
  blockSelfAssign?: boolean
  /** Last confirmed draft. An update writes only the columns that differ from it. */
  previous?: EventFormDraft | null
}): Promise<
  | {
      ok: true
      eventId: string
      status: EventStatus
      assignmentIds: Record<string, string>
      trackingStartFailed: boolean
      trackingStopFailed: boolean
      location_lat: number | null
      location_lng: number | null
      location_pin_source: LocationPinSource | null
      secondary_leads: SecondaryLead[]
    }
  | { ok: false; error: string; fieldErrors?: EventFormErrors; eventId?: string }
> {
  const { draft, shiftLeadId, vehicleKinds, districts, canClearCancelled, previousIsCancelled } =
    input
  const allowPartial = Boolean(input.allowPartial)
  const rejectSelfAssign = Boolean(input.blockSelfAssign) || !draft.id
  if (rejectSelfAssign && createIncludesSelfAssign(shiftLeadId, draft.responders)) {
    return { ok: false, error: SELF_ASSIGN_ON_CREATE_ERROR }
  }
  if (
    draft.id &&
    isAssignedVolunteerEventEditBlocked({
      viewerId: input.viewerId ?? shiftLeadId,
      responderIds: draft.responders.map((row) => row.responder_id),
      secondaryLeadIds: (draft.secondary_leads ?? []).map((row) => row.user_id),
      roles: input.roles,
    })
  ) {
    return { ok: false, error: ASSIGNED_VOLUNTEER_EVENT_EDIT_ERROR }
  }
  if (
    draft.id &&
    isEventEditAgeLocked({ createdAt: draft.created_at, roles: input.roles })
  ) {
    return { ok: false, error: EVENT_EDIT_LOCKED_TOOLTIP }
  }

  const fieldErrors = canPersistEventDraft(draft, districts, {
    allowPartial,
    roads: input.roads,
  })
  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      error: eventCreateBlockedMessage(fieldErrors),
      fieldErrors,
    }
  }

  const cancelledErrors = validateCancelledSave({
    is_cancelled: draft.is_cancelled,
    treatedTotal: totalTreatedQuantity(draft.responders),
    canClearCancelled,
    previousIsCancelled,
  })
  if (cancelledErrors) {
    return {
      ok: false,
      error: cancelledErrors.form ?? CANCELLED_TREATED_BLOCK,
      fieldErrors: cancelledErrors,
    }
  }

  const leadConflictError = await refuseNewResponderWhoIsLead({
    draft,
    previous: input.previous,
    editorId: input.viewerId ?? shiftLeadId,
    editorIsShiftLead: input.roles?.includes('shift_lead') ?? false,
  })
  if (leadConflictError) return { ok: false, error: leadConflictError }

  const nextStatus = deriveEventStatus(draft)

  let locationPayload = buildLocationPayload(draft)
  const roadName = input.roads?.find((row) => row.id === draft.road_id)?.name ?? null
  const placesAssisted = needsPlacesLocation(
    districts,
    draft.district_id,
    input.roads ?? [],
    draft.road_id,
  )
  if (
    eventNeedsPersistedGeocode({
      location: draft.location,
      location_lat: locationPayload.location_lat,
      location_lng: locationPayload.location_lng,
      location_pin_source: locationPayload.location_pin_source,
      roadName,
      placesAssisted,
    })
  ) {
    const query = eventGeocodeQuery(roadName, draft.location)
    const coords = query ? await geocodePlaceQuery(query) : null
    locationPayload = applyAutoGeocodeToLocationPayload(locationPayload, coords)
  }
  const mainLeadId = draft.shift_lead_id?.trim() || shiftLeadId
  const wasCreate = !draft.id
  const overnight = isOvernightEnd(draft.start_time, draft.end_time)
  const eventStartedAt = wallTimestamp(draft.event_date, draft.start_time, 0)
  const eventEndedAt = wallTimestamp(draft.event_date, draft.end_time, overnight ? 1 : 0)
  const nextColumns = eventPersistColumns({
    draft,
    shiftLeadId,
    districts,
    roads: input.roads,
    eventTypes: input.eventTypes,
    allowPartial,
    locationPayload,
  })
  const previousColumns = input.previous
    ? eventPersistColumns({
        draft: input.previous,
        shiftLeadId,
        districts,
        roads: input.roads,
        eventTypes: input.eventTypes,
        allowPartial,
      })
    : null
  // A normal edit patches the diff. A brand-new insert, and a recovered row
  // we are claiming, still write the full draft.
  const eventPatch = previousColumns
    ? changedPersistColumns(previousColumns, nextColumns)
    : nextColumns

  let eventId = draft.id
  const policeEventId =
    typeof nextColumns.police_event_id === 'string' ? nextColumns.police_event_id : null

  const insertPayload = {
    ...nextColumns,
    shift_lead_id: mainLeadId,
    updated_at: new Date().toISOString(),
  }
  const payloadWithoutOptional = stripOptionalEventColumnsFromPayload(insertPayload)

  if (!eventId && policeEventId) {
    eventId =
      (await lookupOwnResumableEventId({
        eventDate: draft.event_date,
        policeEventId,
        viewerLeadId: mainLeadId,
      })) ?? undefined
  }

  let promotionStopFailed = false
  if (eventId) {
    const promoted = await promoteResponderBecomingMainLead({
      eventId,
      patch: eventPatch,
      draft,
      previous: input.previous,
    })
    if (!promoted.ok) return { ...promoted, eventId }
    promotionStopFailed = promoted.trackingStopFailed
    const error = await writeEventColumns(eventId, eventPatch)
    if (error) {
      const persist = eventPersistFailure(error)
      return { ok: false, ...persist, eventId }
    }
  } else {
    let { data, error } = await supabase
      .from('events')
      .insert(insertPayload)
      .select('id')
      .single()
    if (error && isMissingOptionalEventColumn(error)) {
      const retry = await supabase
        .from('events')
        .insert({ ...payloadWithoutOptional, shift_lead_id: mainLeadId })
        .select('id')
        .single()
      data = retry.data as typeof data
      error = retry.error
    }
    if (error || !data) {
      const recovered =
        policeEventId
          ? await lookupOwnResumableEventId({
              eventDate: draft.event_date,
              policeEventId,
              viewerLeadId: mainLeadId,
            })
          : null
      if (!recovered) {
        const persist = eventPersistFailure(error)
        return { ok: false, ...persist }
      }
      eventId = recovered
      const retryError = await writeEventColumns(
        eventId,
        previousColumns ? eventPatch : nextColumns,
      )
      if (retryError) {
        const persist = eventPersistFailure(retryError)
        return { ok: false, ...persist, eventId }
      }
    } else {
      eventId = data.id as string
    }
  }

  const previousStartedAt = input.previous
    ? wallTimestamp(input.previous.event_date, input.previous.start_time ?? '', 0)
    : null
  const previousOvernight = input.previous
    ? isOvernightEnd(input.previous.start_time ?? '', input.previous.end_time ?? '')
    : false
  const previousEndedAt = input.previous
    ? wallTimestamp(
        input.previous.event_date,
        input.previous.end_time ?? '',
        previousOvernight ? 1 : 0,
      )
    : null

  const creatorSecondary = wasCreate
    ? createTimeCreatorSecondary({ creatorId: shiftLeadId, mainLeadId })
    : null
  const skipSecondary =
    !wasCreate &&
    Boolean(input.previous) &&
    secondaryLeadsUnchanged(input.previous?.secondary_leads, draft.secondary_leads ?? [])
  // A secondary who becomes a responder is removed before the responders are
  // written, so a person who moves between the two roles in one save never holds
  // both. Other removals wait until the responders have been saved.
  if (!skipSecondary) {
    const removal = await removeUnwantedSecondaryLeads({
      eventId,
      desired: draft.secondary_leads ?? [],
      creatorSecondary,
      onlyUserIds: new Set(draft.responders.map((row) => row.responder_id)),
    })
    if (!removal.ok) return { ...removal, eventId }
  }

  const sync = await syncResponders({
    eventId,
    eventDate: draft.event_date,
    startedAt: eventStartedAt,
    endedAt: eventEndedAt,
    previousStartedAt,
    previousEndedAt,
    responders: draft.responders,
    previousResponders: input.previous?.responders ?? null,
    vehicleKinds,
    isCancelled: draft.is_cancelled,
  })
  if (!sync.ok) return { ...sync, eventId }

  if (nextStatus === 'done') {
    const { error } = await supabase
      .from('events')
      .update({ status: 'done', updated_at: new Date().toISOString() })
      .eq('id', eventId)
    if (error) {
      const persist = eventPersistFailure(error)
      return { ok: false, ...persist, eventId }
    }
  }

  if (!skipSecondary) {
    const removal = await removeUnwantedSecondaryLeads({
      eventId,
      desired: draft.secondary_leads ?? [],
      creatorSecondary,
    })
    if (!removal.ok) return { ...removal, eventId }
  }

  const secondarySync = skipSecondary
    ? { ok: true as const, secondaries: draft.secondary_leads ?? [] }
    : await addMissingSecondaryLeads({
        eventId,
        desired: draft.secondary_leads ?? [],
        creatorSecondary,
      })
  if (!secondarySync.ok) return { ...secondarySync, eventId }

  const notifyIds = fillReadyNotifyIds(sync.previousKm, sync.nextKmRows)
  if (notifyIds.length > 0 && !draft.is_cancelled) {
    // Soft-fail: event save already succeeded.
    void notifyFillReady({ eventResponderIds: notifyIds }).catch(() => {})
  }

  const nextAssignments = draft.responders.flatMap((responder) => {
    const assignmentId = sync.assignmentIds[responder.responder_id]
    if (!assignmentId) return []
    const previous = sync.previousAssignments.find((row) => row.id === assignmentId)
    return [{ id: assignmentId, endedAt: previous?.endedAt ?? null }]
  })
  const trackingPlan = planTrackingSync({
    previous: sync.previousAssignments,
    next: nextAssignments,
  })
  const leftoverStopIds = trackingPlan.stopIds.filter((id) => !sync.removedIds.includes(id))
  let trackingStopFailed = sync.trackingStopFailed || promotionStopFailed
  let trackingStartFailed = false
  if (leftoverStopIds.length > 0) {
    const stopped = await stopResponderTracking(leftoverStopIds)
    if (!stopped.ok) trackingStopFailed = true
  }
  if (trackingPlan.startIds.length > 0) {
    const started = await startResponderTracking(trackingPlan.startIds)
    if (!started.ok) trackingStartFailed = true
  }

  return {
    ok: true,
    eventId,
    status: nextStatus,
    assignmentIds: sync.assignmentIds,
    trackingStartFailed,
    trackingStopFailed,
    location_lat: locationPayload.location_lat,
    location_lng: locationPayload.location_lng,
    location_pin_source: locationPayload.location_pin_source,
    secondary_leads: secondarySync.secondaries,
  }
}

async function fetchSecondaryLeads(eventId: string): Promise<SecondaryLead[]> {
  const { data, error } = await supabase
    .from('event_secondary_leads')
    .select(
      'user_id, locked, added_at, profile:profiles!event_secondary_leads_user_id_fkey(full_name, callsign)',
    )
    .eq('event_id', eventId)
    .order('added_at', { ascending: true })
  if (error) return []
  return mapSecondaryLeadRows(data)
}

function wantedSecondaryLeads(
  desired: SecondaryLead[],
  creatorSecondary: { user_id: string; locked: false } | null,
): Map<string, { locked: boolean }> {
  const wanted = new Map<string, { locked: boolean }>()
  for (const row of desired) {
    if (row.user_id) wanted.set(row.user_id, { locked: row.locked })
  }
  if (creatorSecondary) {
    const current = wanted.get(creatorSecondary.user_id)
    wanted.set(creatorSecondary.user_id, { locked: Boolean(current?.locked) })
  }
  return wanted
}

async function removeUnwantedSecondaryLeads(input: {
  eventId: string
  desired: SecondaryLead[]
  creatorSecondary: { user_id: string; locked: false } | null
  /** When set, only these people are removed. */
  onlyUserIds?: ReadonlySet<string>
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const existing = await fetchSecondaryLeads(input.eventId)
  const wanted = wantedSecondaryLeads(input.desired, input.creatorSecondary)
  for (const row of existing) {
    const inScope = !input.onlyUserIds || input.onlyUserIds.has(row.user_id)
    if (inScope && !wanted.has(row.user_id) && !row.locked) {
      const { error } = await supabase
        .from('event_secondary_leads')
        .delete()
        .eq('event_id', input.eventId)
        .eq('user_id', row.user_id)
        .eq('locked', false)
      if (error) {
        return { ok: false, error: eventPersistFailure(error).error }
      }
    }
  }
  return { ok: true }
}

async function isShiftBornEvent(eventId: string): Promise<boolean> {
  const { data } = await supabase.from('events').select('origin').eq('id', eventId).maybeSingle()
  return data?.origin === 'shift'
}

/**
 * Refuses, before anything is written, a new responder who is also a lead.
 * The database refuses it too, but only after the event columns are saved and
 * the editor has become a locked secondary, which leaves a half-saved event.
 * A shift-born event is exempt in the database, so it is exempt here.
 */
async function refuseNewResponderWhoIsLead(input: {
  draft: EventFormDraft
  previous: EventFormDraft | null | undefined
  editorId: string
  editorIsShiftLead: boolean
}): Promise<string | null> {
  const { draft, previous } = input
  if (!draft.id || !previous) return null
  const conflicts = newResponderLeadConflicts({
    mainLeadId: draft.shift_lead_id?.trim() ?? '',
    secondaryLeadIds: (draft.secondary_leads ?? []).map((row) => row.user_id),
    editorBecomesLead: input.editorIsShiftLead ? input.editorId : null,
    previousResponderIds: previous.responders.map((row) => row.responder_id),
    responderIds: draft.responders.map((row) => row.responder_id),
  })
  if (conflicts.length === 0) return null
  if (await isShiftBornEvent(draft.id)) return null
  return LEAD_AS_RESPONDER_ERROR
}

/**
 * A responder who is promoted to main lead in the same save must leave the crew
 * and become main in one database step, or the database refuses the new main.
 * One step means a failed promotion deletes nothing.
 */
async function promoteResponderBecomingMainLead(input: {
  eventId: string
  patch: Record<string, PersistColumnValue>
  draft: EventFormDraft
  previous: EventFormDraft | null | undefined
}): Promise<{ ok: true; trackingStopFailed: boolean } | { ok: false; error: string }> {
  const nextMainId = input.patch.shift_lead_id
  if (typeof nextMainId !== 'string' || !input.previous) {
    return { ok: true, trackingStopFailed: false }
  }
  const staysResponder = input.draft.responders.some((row) => row.responder_id === nextMainId)
  if (staysResponder) return { ok: true, trackingStopFailed: false }
  const assignment = input.previous.responders.find((row) => row.responder_id === nextMainId)
  if (!assignment?.assignmentId) return { ok: true, trackingStopFailed: false }
  const { error } = await supabase.rpc('promote_responder_to_main_lead', {
    p_event_id: input.eventId,
    p_new_main_id: nextMainId,
  })
  if (error) return { ok: false, error: eventPersistFailure(error).error }
  const stopped = await stopResponderTracking([assignment.assignmentId])
  return { ok: true, trackingStopFailed: !stopped.ok }
}

async function addMissingSecondaryLeads(input: {
  eventId: string
  desired: SecondaryLead[]
  creatorSecondary: { user_id: string; locked: false } | null
}): Promise<{ ok: true; secondaries: SecondaryLead[] } | { ok: false; error: string }> {
  const existing = await fetchSecondaryLeads(input.eventId)
  const wanted = wantedSecondaryLeads(input.desired, input.creatorSecondary)

  for (const [userId, row] of wanted) {
    const found = existing.find((item) => item.user_id === userId)
    if (!found) {
      const { error } = await supabase.from('event_secondary_leads').insert({
        event_id: input.eventId,
        user_id: userId,
        locked: row.locked,
      })
      if (error) {
        return { ok: false, error: eventPersistFailure(error).error }
      }
    } else if (row.locked && !found.locked) {
      const { error } = await supabase
        .from('event_secondary_leads')
        .update({ locked: true })
        .eq('event_id', input.eventId)
        .eq('user_id', userId)
      if (error) {
        return { ok: false, error: eventPersistFailure(error).error }
      }
    }
  }

  return { ok: true, secondaries: await fetchSecondaryLeads(input.eventId) }
}

async function writeEventColumns(
  eventId: string,
  columns: Record<string, PersistColumnValue>,
): Promise<{ code?: string; message?: string } | null> {
  if (Object.keys(columns).length === 0) return null
  const payload = { ...columns, updated_at: new Date().toISOString() }
  let { error } = await supabase.from('events').update(payload).eq('id', eventId)
  if (error && isMissingOptionalEventColumn(error)) {
    const retry = await supabase
      .from('events')
      .update(stripOptionalEventColumnsFromPayload(payload))
      .eq('id', eventId)
    error = retry.error
  }
  return error
}

async function syncResponders(input: {
  eventId: string
  eventDate: string
  startedAt: string | null
  endedAt: string | null
  previousStartedAt: string | null
  previousEndedAt: string | null
  responders: ResponderDraft[]
  previousResponders: ResponderDraft[] | null
  vehicleKinds: LookupOption[]
  isCancelled: boolean
}): Promise<
  | {
      ok: true
      assignmentIds: Record<string, string>
      previousKm: { id: string; total_km: number | null }[]
      nextKmRows: { assignmentId: string; totalKm: number | null }[]
      previousAssignments: { id: string; endedAt: string | null }[]
      removedIds: string[]
      trackingStopFailed: boolean
    }
  | { ok: false; error: string }
> {
  const { eventId, startedAt, endedAt, responders, vehicleKinds, isCancelled } = input

  const { data: existing, error: existingError } = await supabase
    .from('event_responders')
    .select('id, responder_id, total_km, ended_at')
    .eq('event_id', eventId)

  if (existingError) {
    return { ok: false, error: eventPersistFailure(existingError).error }
  }

  const previousAssignments = (existing ?? []).map((row) => ({
    id: row.id as string,
    endedAt: (row.ended_at as string | null) ?? null,
  }))

  const existingByResponder = new Map(
    (existing ?? []).map((row) => [row.responder_id as string, row.id as string]),
  )
  const previousKm = (existing ?? []).map((row) => ({
    id: row.id as string,
    total_km: (row.total_km as number | null) ?? null,
  }))
  const keepIds = new Set(responders.map((row) => row.responder_id))
  const toRemove = (existing ?? []).filter((row) => !keepIds.has(row.responder_id as string))
  const removedIds = toRemove.map((row) => row.id as string)
  let trackingStopFailed = false

  if (removedIds.length > 0) {
    const stopped = await stopResponderTracking(removedIds)
    if (!stopped.ok) trackingStopFailed = true
    const { error } = await supabase.from('event_responders').delete().in('id', removedIds)
    if (error) {
      return { ok: false, error: eventPersistFailure(error).error }
    }
  }

  const assignmentIds: Record<string, string> = {}
  const nextKmRows: { assignmentId: string; totalKm: number | null }[] = []

  for (const responder of responders) {
    const km = leadKmForSave(responder.hasVehicle, responder.total_km)
    if (km != null && Number.isNaN(km)) {
      return { ok: false, error: 'קילומטרים חייבים להיות מספר.' }
    }

    // Copy event times onto responders so freeze / reports keep a start; do not
    // clear an existing ended_at (live tracking) when the event end is empty.
    const responderStartedAt = startedAt
    const responderEndedAt = endedAt

    const previousRow =
      input.previousResponders?.find((row) => row.responder_id === responder.responder_id) ??
      null
    const leadPatch = responderLeadPatch({
      previous: previousRow,
      next: responder,
      startedAt: responderStartedAt,
      endedAt: responderEndedAt,
      previousStartedAt: input.previousStartedAt,
      previousEndedAt: input.previousEndedAt,
    })

    // Draft may lack assignmentId after the first insert in this session — reuse DB row.
    let assignmentId =
      responder.assignmentId ?? existingByResponder.get(responder.responder_id) ?? undefined
    if (assignmentId) {
      if (Object.keys(leadPatch).length > 0) {
        const { error } = await supabase
          .from('event_responders')
          .update({ ...leadPatch, updated_at: new Date().toISOString() })
          .eq('id', assignmentId)
        if (error) {
          return { ok: false, error: eventPersistFailure(error).error }
        }
      }
    } else {
      const { data, error } = await supabase
        .from('event_responders')
        .insert({
          event_id: eventId,
          responder_id: responder.responder_id,
          started_at: responderStartedAt,
          ended_at: responderEndedAt,
          total_km: km,
          emergency_means: responder.emergency_means,
          status: 'pending',
        })
        .select('id')
        .single()
      if (error || !data) {
        return { ok: false, error: eventPersistFailure(error).error }
      }
      assignmentId = data.id as string
      existingByResponder.set(responder.responder_id, assignmentId)
    }

    assignmentIds[responder.responder_id] = assignmentId
    nextKmRows.push({ assignmentId, totalKm: km })

    const rewriteTreated =
      isCancelled || shouldRewriteTreatedVehicles(previousRow?.treated ?? null, responder.treated)
    if (!rewriteTreated) continue

    const { error: clearError } = await supabase
      .from('event_treated_vehicles')
      .delete()
      .eq('event_responder_id', assignmentId)
    if (clearError) {
      return { ok: false, error: eventPersistFailure(clearError).error }
    }

    if (!isCancelled) {
      const treatedRows: {
        event_responder_id: string
        vehicle_kind_id: string
        quantity: number
      }[] = []
      for (const kind of vehicleKinds) {
        const quantity =
          responder.treated.find((row) => row.vehicle_kind_id === kind.id)?.quantity ?? 0
        if (quantity > 0) {
          treatedRows.push({
            event_responder_id: assignmentId,
            vehicle_kind_id: kind.id,
            quantity,
          })
        }
      }

      if (treatedRows.length > 0) {
        const { error } = await supabase.from('event_treated_vehicles').insert(treatedRows)
        if (error) {
          return { ok: false, error: eventPersistFailure(error).error }
        }
      }
    }
  }

  return {
    ok: true,
    assignmentIds,
    previousKm,
    nextKmRows,
    previousAssignments,
    removedIds,
    trackingStopFailed,
  }
}
