import { addCalendarDays } from './mineListSections'
import { searchQueryVariants } from './searchQuery'
import { isWaitingForShiftEnd, shiftRecordLogStatus } from './shiftLogStatus'
import { supabase } from './supabase'
import { isMissingOnSitePatrolColumn } from './onSitePatrol'
import { RESPONDER_FREEZE_FIELDS, withResponderFreeze } from './responderFreezeSchema'
import type { EventStatus, ShiftStatus } from './status'

export type ShiftVehicleType = 'patrol_north' | 'patrol_center' | 'personal'

export type ShiftKind = 'morning' | 'midday' | 'reinforcement' | 'escort' | 'other'

export const VEHICLE_TYPE_LABELS: Record<ShiftVehicleType, string> = {
  patrol_north: 'ניידת צפון',
  patrol_center: 'ניידת מרכז',
  personal: 'רכב פרטי',
}

export const SHIFT_KIND_LABELS: Record<ShiftKind, string> = {
  morning: 'בוקר',
  midday: 'צהריים',
  reinforcement: 'תגבור',
  escort: 'ליווי',
  other: 'אחר',
}

export const SHIFT_KIND_OPTIONS: { value: ShiftKind; label: string }[] = [
  { value: 'morning', label: SHIFT_KIND_LABELS.morning },
  { value: 'midday', label: SHIFT_KIND_LABELS.midday },
  { value: 'reinforcement', label: SHIFT_KIND_LABELS.reinforcement },
  { value: 'escort', label: SHIFT_KIND_LABELS.escort },
  { value: 'other', label: SHIFT_KIND_LABELS.other },
]

export function defaultShiftHours(kind: ShiftKind): { start: string; end: string } | null {
  if (kind === 'morning') return { start: '07:00', end: '15:00' }
  if (kind === 'midday') return { start: '15:00', end: '21:00' }
  return null
}

export type ShiftResponderSummary = {
  id: string
  responder_id: string
}

export type ShiftLinkedEventSummary = {
  id: string
  event_id: string
}

export type ShiftBornEventSummary = {
  id: string
  event_type_id?: string | null
  event_date: string
  created_at?: string
  police_event_id: string | null
  status: EventStatus
  is_cancelled?: boolean
  treatment_detail: string | null
  treatment_notes: string | null
  road_id: string | null
  location: string | null
  on_site_patrol?: string | null
  emergency_means: boolean
  event_type: { name: string } | null
  last_saved: { full_name: string } | null
  frozen_over_60km?: boolean
  frozen_suspicious_duplicate?: boolean
  responders?: {
    responder_id: string
    frozen_over_60km?: boolean
    frozen_suspicious_duplicate?: boolean
  }[]
  updated_at?: string
  treated: { id?: string; vehicle_kind_id?: string; quantity?: number }[]
  /** Shift detail only: the shift form re-sends these, and the save RPC replaces them. */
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
}

export type ShiftListItem = {
  id: string
  shift_date: string
  shift_kind: ShiftKind
  vehicle_type: ShiftVehicleType
  status: ShiftStatus
  odometer_start: number | null
  odometer_end: number | null
  starts_at: string | null
  ends_at: string | null
  personal_vehicle: { plate_number: string } | null
  shift_lead: { full_name: string; callsign: string } | null
  responders: ShiftResponderSummary[]
  linked_events: ShiftLinkedEventSummary[]
  born_events: ShiftBornEventSummary[]
  last_saved: { full_name: string } | null
}

export const SHIFT_LIST_SELECT = `
  id,
  shift_date,
  starts_at,
  ends_at,
  shift_kind,
  vehicle_type,
  status,
  odometer_start,
  odometer_end,
  personal_vehicle:vehicles!shifts_personal_vehicle_id_fkey(plate_number),
  shift_lead:profiles!shifts_shift_lead_id_fkey(full_name, callsign),
  responders:shift_responders(id, responder_id),
  linked_events:shift_events(id, event_id),
  born_events:events!events_shift_id_fkey(
    id,
    event_date,
    police_event_id,
    status,
    is_cancelled,
    treatment_detail,
    treatment_notes,
    road_id,
    location,
    on_site_patrol,
    emergency_means,
    frozen_over_60km,
    frozen_suspicious_duplicate,
    responders:event_responders(${RESPONDER_FREEZE_FIELDS} responder_id),
    event_type:event_types(name),
    last_saved:profiles!events_last_saved_by_fkey(full_name),
    treated:event_treated_vehicles!event_treated_vehicles_event_id_fkey(id)
  ),
  last_saved:profiles!shifts_last_saved_by_fkey(full_name)
`

/** Fetch cap for the unit shifts table. Search can hydrate older rows. */
export const UNIT_SHIFTS_LIST_LIMIT = 200

/** Default visible window on משמרות. Load-more expands by this many days. */
export const UNIT_SHIFTS_WINDOW_DAYS = 30

export const UNIT_SHIFTS_RECENT_EMPTY_TITLE = 'לא נמצאו משמרות מ-30 הימים האחרונים'

export const UNIT_SHIFTS_LOAD_MORE_LABEL = 'טען עוד'

export function unitShiftsListHint(days: number): string {
  return `מציג משמרות מ-${days} הימים האחרונים. ניתן להשתמש בחיפוש לשליפת משמרות ישנות יותר`
}

export function compareShiftsByDateDesc(
  a: { shift_date: string; id: string },
  b: { shift_date: string; id: string },
): number {
  if (a.shift_date !== b.shift_date) return a.shift_date < b.shift_date ? 1 : -1
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0
}

export function sortShiftsByDateDesc<T extends { shift_date: string; id: string }>(shifts: T[]): T[] {
  return [...shifts].sort(compareShiftsByDateDesc)
}

export function unitShiftsWindowStart(today: string, windowsLoaded: number): string {
  const windows = Math.max(1, windowsLoaded)
  return addCalendarDays(today, -(windows * UNIT_SHIFTS_WINDOW_DAYS))
}

export function partitionUnitShiftsByWindow<T>(
  shifts: T[],
  opts: { dateOf: (shift: T) => string; today: string; windowsLoaded: number },
): { visible: T[]; hasMore: boolean } {
  const start = unitShiftsWindowStart(opts.today, opts.windowsLoaded)
  const visible: T[] = []
  let hasMore = false
  for (const shift of shifts) {
    if (opts.dateOf(shift) >= start) visible.push(shift)
    else hasMore = true
  }
  visible.sort((a, b) => {
    const left = opts.dateOf(a)
    const right = opts.dateOf(b)
    if (left !== right) return left < right ? 1 : -1
    return 0
  })
  return { visible, hasMore }
}

export function missingSearchShiftIds(
  loadedIds: Iterable<string>,
  searchIds: ReadonlySet<string>,
): string[] {
  const loaded = new Set(loadedIds)
  return [...searchIds].filter((id) => !loaded.has(id))
}

export function mergeShiftLists(
  loaded: ShiftListItem[],
  extras: ShiftListItem[],
): ShiftListItem[] {
  const byId = new Map<string, ShiftListItem>()
  for (const shift of loaded) byId.set(shift.id, shift)
  for (const shift of extras) {
    if (!byId.has(shift.id)) byId.set(shift.id, shift)
  }
  return [...byId.values()].sort(compareShiftsByDateDesc)
}

export function filterUnitShiftsForList(
  shifts: ShiftListItem[],
  opts: { searchIds: ReadonlySet<string> | null },
): ShiftListItem[] {
  const matched =
    opts.searchIds === null ? shifts : shifts.filter((shift) => opts.searchIds!.has(shift.id))
  return sortShiftsByDateDesc(matched)
}

function withoutOnSitePatrol(select: string): string {
  return select.replace('\n    on_site_patrol,', '')
}

/** Unit-wide list for shift-leads and admins; RLS narrows it for everyone else. */
export async function fetchShifts(opts?: { limit?: number }): Promise<ShiftListItem[]> {
  const full = await withResponderFreeze(SHIFT_LIST_SELECT)
  const run = (select: string) => {
    let query = supabase
      .from('shifts')
      .select(select)
      .order('shift_date', { ascending: false })
      .order('created_at', { ascending: false })
    if (opts?.limit != null) query = query.limit(opts.limit)
    return query
  }

  let { data, error } = await run(full)
  if (error && isMissingOnSitePatrolColumn(error)) {
    ;({ data, error } = await run(withoutOnSitePatrol(full)))
  }

  if (error) throw new Error(error.message)
  return (data ?? []) as unknown as ShiftListItem[]
}

const SHIFT_ID_CHUNK = 100

/** Hydrate unit-list rows for search hits that are outside the default window. */
export async function fetchShiftsByIds(ids: string[]): Promise<ShiftListItem[]> {
  if (ids.length === 0) return []

  const chunks: string[][] = []
  for (let i = 0; i < ids.length; i += SHIFT_ID_CHUNK) {
    chunks.push(ids.slice(i, i + SHIFT_ID_CHUNK))
  }

  const rows: ShiftListItem[] = []
  const full = await withResponderFreeze(SHIFT_LIST_SELECT)
  for (const chunk of chunks) {
    const run = (select: string) =>
      supabase
        .from('shifts')
        .select(select)
        .in('id', chunk)
        .order('shift_date', { ascending: false })
        .order('created_at', { ascending: false })
    let { data, error } = await run(full)
    if (error && isMissingOnSitePatrolColumn(error)) {
      ;({ data, error } = await run(withoutOnSitePatrol(full)))
    }

    if (error) throw new Error(error.message)
    rows.push(...((data ?? []) as unknown as ShiftListItem[]))
  }

  return mergeShiftLists([], rows)
}

/** Unit-list text search ids (shift_lead+). Empty trimmed needle → []. */
export async function searchUnitShiftIds(needle: string): Promise<string[]> {
  const variants = searchQueryVariants(needle)
  if (variants.length === 0) return []

  const batches = await Promise.all(
    variants.map(async (variant) => {
      const { data, error } = await supabase.rpc('search_unit_shift_ids', {
        p_needle: variant,
      })
      if (error) throw new Error(error.message)
      return (data ?? []) as string[]
    }),
  )
  return [...new Set(batches.flat())]
}

/** Shifts the viewer is assigned to as a responder. */
export async function fetchMyShifts(userId: string): Promise<ShiftListItem[]> {
  const { data: assignments, error: assignmentsError } = await supabase
    .from('shift_responders')
    .select('shift_id')
    .eq('responder_id', userId)

  if (assignmentsError) throw new Error(assignmentsError.message)

  const shiftIds = (assignments ?? []).map((row) => row.shift_id as string)
  if (shiftIds.length === 0) return []

  const full = await withResponderFreeze(SHIFT_LIST_SELECT)
  const run = (select: string) =>
    supabase
      .from('shifts')
      .select(select)
      .in('id', shiftIds)
      .order('shift_date', { ascending: false })
  let { data, error } = await run(full)
  if (error && isMissingOnSitePatrolColumn(error)) {
    ;({ data, error } = await run(withoutOnSitePatrol(full)))
  }

  if (error) throw new Error(error.message)
  return (data ?? []) as unknown as ShiftListItem[]
}

export type ShiftEventTypeCount = {
  id: string
  event_type_id: string
  count: number
  event_type: { name: string } | null
}

export type ShiftTreatedVehicleCount = {
  id: string
  vehicle_kind_id: string
  count: number
  vehicle_kind: { name: string } | null
}

export type ShiftLinkedEventDetail = {
  id: string
  event_id: string
  event: {
    event_date: string
    police_event_id: string | null
    is_cancelled: boolean
    event_type: { name: string } | null
  } | null
}

export type ShiftResponderDetail = ShiftResponderSummary & {
  profile: { full_name: string; callsign: string } | null
}

export type ShiftDetail = Omit<ShiftListItem, 'responders' | 'linked_events'> & {
  shift_lead_id: string | null
  /** Null on shifts made before created_by existed: the shift lead counts as creator. */
  created_by: string | null
  personal_vehicle_id: string | null
  /** Unit of the two readings. total_km is always km. */
  odometer_unit?: string | null
  total_km: number | null
  notes: string | null
  updated_at: string
  responders: ShiftResponderDetail[]
  linked_events: ShiftLinkedEventDetail[]
  event_type_counts: ShiftEventTypeCount[]
  treated_vehicle_counts: ShiftTreatedVehicleCount[]
}

const SHIFT_DETAIL_SELECT = `
  id,
  shift_date,
  starts_at,
  ends_at,
  shift_kind,
  vehicle_type,
  status,
  shift_lead_id,
  created_by,
  personal_vehicle_id,
  odometer_start,
  odometer_end,
  odometer_unit,
  total_km,
  notes,
  updated_at,
  personal_vehicle:vehicles!shifts_personal_vehicle_id_fkey(plate_number),
  shift_lead:profiles!shifts_shift_lead_id_fkey(full_name, callsign),
  last_saved:profiles!shifts_last_saved_by_fkey(full_name),
  born_events:events!events_shift_id_fkey(
    id,
    event_type_id,
    event_date,
    created_at,
    police_event_id,
    status,
    is_cancelled,
    treatment_detail,
    treatment_notes,
    road_id,
    location,
    on_site_patrol,
    emergency_means,
    updated_at,
    frozen_over_60km,
    frozen_suspicious_duplicate,
    responders:event_responders(${RESPONDER_FREEZE_FIELDS} responder_id),
    event_type:event_types(name),
    last_saved:profiles!events_last_saved_by_fkey(full_name),
    treated:event_treated_vehicles!event_treated_vehicles_event_id_fkey(vehicle_kind_id, quantity),
    treated_plates:event_treated_plates!event_treated_plates_event_id_fkey(plate_type, plate_number, model, color, left_where, manufacturer, logo_slug, sort_order)
  ),
  responders:shift_responders(
    id,
    responder_id,
    profile:profiles(full_name, callsign)
  ),
  linked_events:shift_events(
    id,
    event_id,
    event:events(
      event_date,
      police_event_id,
      is_cancelled,
      event_type:event_types(name)
    )
  ),
  event_type_counts:shift_event_type_counts(
    id,
    event_type_id,
    count,
    event_type:event_types(name)
  ),
  treated_vehicle_counts:shift_treated_vehicle_counts(
    id,
    vehicle_kind_id,
    count,
    vehicle_kind:vehicle_kinds(name)
  )
`

async function selectShiftDetail(shiftId: string, select: string) {
  return supabase
    .from('shifts')
    .select(await withResponderFreeze(select))
    .eq('id', shiftId)
    .maybeSingle()
}

/** The site can go live a few minutes before the created_by column exists. */
function isMissingCreatedByColumn(message: string): boolean {
  return message.includes('created_by')
}

export async function fetchShiftDetail(shiftId: string): Promise<ShiftDetail | null> {
  let select = SHIFT_DETAIL_SELECT
  let { data, error } = await selectShiftDetail(shiftId, select)

  if (error && isMissingCreatedByColumn(error.message)) {
    select = select.replace('  created_by,\n', '')
    ;({ data, error } = await selectShiftDetail(shiftId, select))
  }

  if (error && isMissingOnSitePatrolColumn(error)) {
    select = select.replace('\n    on_site_patrol,', '')
    ;({ data, error } = await selectShiftDetail(shiftId, select))
  }

  if (error) throw new Error(error.message)
  if (data == null) return null
  const detail = data as unknown as ShiftDetail
  return { ...detail, created_by: detail.created_by ?? null }
}

/** YYYY-MM-DD in Asia/Jerusalem — same calendar as shift_date. */
export function jerusalemToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date())
}

/** Assigned responders may edit on the shift date or later; future stays view-only. */
export function canEditShiftByDate(shiftDate: string, today: string = jerusalemToday()): boolean {
  return shiftDate <= today
}

export const SHIFT_TOO_EARLY_MESSAGE = 'ניתן לערוך החל מתאריך המשמרת'

/** Lead/admin may document any date; responders only on/after the shift date. */
export function canDocumentShift(input: {
  shiftDate: string
  canManageLead: boolean
  today?: string
}): boolean {
  if (input.canManageLead) return true
  return !isShiftFuture(input.shiftDate, input.today)
}

export function isShiftFuture(
  shiftDate: string,
  today: string = jerusalemToday(),
): boolean {
  return shiftDate > today
}

/** Past/today shift that is not fully logged — same rule as the nav attention dot. */
export function isShiftPendingLog(
  shift: {
    shift_date: string
    status?: ShiftStatus
    vehicle_type?: ShiftVehicleType
    odometer_start?: number | null
    odometer_end?: number | null
    ends_at?: string | null
    born_events?: ShiftListItem['born_events']
  },
  today: string = jerusalemToday(),
): boolean {
  if (isShiftFuture(shift.shift_date, today)) return false
  if (shift.born_events) {
    return (
      shiftRecordLogStatus({
        vehicle_type: shift.vehicle_type ?? null,
        odometer_start: shift.odometer_start ?? null,
        odometer_end: shift.odometer_end ?? null,
        ends_at: shift.ends_at,
        born_events: shift.born_events,
      }) !== 'closed'
    )
  }
  if (shift.status) return shift.status !== 'closed' || isWaitingForShiftEnd(shift)
  return shift.odometer_start == null || shift.odometer_end == null
}
