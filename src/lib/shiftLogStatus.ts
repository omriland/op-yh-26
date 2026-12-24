import { isShiftBornEventEmpty, type ShiftBornEventSnapshot } from './shiftBornEvents'
import { crewEditExpired } from './shiftCrewEditLimit'
import type { ShiftVehicleType } from './shifts'
import type { EventStatus, ShiftStatus } from './status'

/**
 * Shift chips follow documentation, not the clock and not a start/close button.
 *
 *   ממתין לתיעוד  — nothing logged yet
 *   תועד חלקית    — a responder started the shift or an event, but something is still open
 *   נסגרה  — both odometers are in, and every shift-born event is done
 *
 * In a ניידת the odometers are optional: once the shift has events and all are done, it
 * is closed without them. A ניידת shift with no events still needs both, or it would be
 * closed the moment it is created.
 *
 * refresh_shift_log_status in the database holds the same rule, except the wait for the
 * end of the shift (see isWaitingForShiftEnd).
 *
 * Empty event slots the lead created do not count as logging. Stored DB value
 * `in_progress` is the open state (the enum predates this meaning).
 */
export function eventToLogSnapshot(event: {
  status: EventStatus
  police_event_id: string | null
  treatment_detail: string | null
  treatment_notes: string | null
  road_id?: string | null
  location?: string | null
  on_site_patrol?: string | null
  emergency_means?: boolean
  treated?: ReadonlyArray<{ quantity?: number | null }> | null
  treated_plates?: ReadonlyArray<unknown> | null
  treated_count?: number
}): ShiftBornEventSnapshot {
  const treated_count =
    event.treated_count ??
    (event.treated ?? []).reduce((sum, row) => sum + (row.quantity ?? 0), 0) +
      (event.treated_plates?.length ?? 0)
  return {
    status: event.status,
    police_event_id: event.police_event_id,
    treatment_detail: event.treatment_detail,
    treatment_notes: event.treatment_notes,
    road_id: event.road_id,
    location: event.location,
    on_site_patrol: event.on_site_patrol,
    emergency_means: event.emergency_means,
    treated_count,
  }
}

export function isShiftFullyLogged(
  odometerStart: number | null,
  odometerEnd: number | null,
): boolean {
  return odometerStart != null && odometerEnd != null
}

export const SHIFT_ODOMETER_OPTIONAL_HINT = 'לא חובה בניידת'
export const ADD_OPTIONAL_ODOMETER_LABEL = 'הוספת ק״מ'

/** Kilometres may be left out in a ניידת. An unknown vehicle keeps them required. */
export function isShiftOdometerOptional(vehicleType: ShiftVehicleType | null): boolean {
  return vehicleType === 'patrol_north' || vehicleType === 'patrol_center'
}

export function isShiftLogStarted(
  odometerStart: number | null,
  odometerEnd: number | null,
): boolean {
  return odometerStart != null || odometerEnd != null
}

export function isEventLogStarted(event: ShiftBornEventSnapshot): boolean {
  return event.status === 'done' || !isShiftBornEventEmpty(event)
}

/**
 * A ניידת shift that lacks a reading is not closed while its hours are running: more
 * events may still come. The stored status has no clock, so it can already be closed.
 */
export function isWaitingForShiftEnd(
  shift: {
    vehicle_type?: ShiftVehicleType | null
    odometer_start?: number | null
    odometer_end?: number | null
    ends_at?: string | null
  },
  now: Date = new Date(),
): boolean {
  if (!isShiftOdometerOptional(shift.vehicle_type ?? null)) return false
  if (isShiftFullyLogged(shift.odometer_start ?? null, shift.odometer_end ?? null)) return false
  return shift.ends_at != null && now < new Date(shift.ends_at)
}

/**
 * The status the screens show. Unlike the stored one, it waits for the end of the shift
 * (see isWaitingForShiftEnd).
 */
export function deriveShiftLogStatus(
  input: {
    vehicle_type: ShiftVehicleType | null
    odometer_start: number | null
    odometer_end: number | null
    ends_at?: string | null
    events: readonly ShiftBornEventSnapshot[]
  },
  now: Date = new Date(),
): ShiftStatus {
  const shiftDone = isShiftFullyLogged(input.odometer_start, input.odometer_end)
  const eventsDone = input.events.every((event) => event.status === 'done')
  if (shiftDone && eventsDone) return 'closed'

  const closesWithoutOdometer =
    isShiftOdometerOptional(input.vehicle_type) &&
    input.events.length > 0 &&
    !isWaitingForShiftEnd(input, now)
  if (closesWithoutOdometer && eventsDone) return 'closed'

  const anyEventStarted = input.events.some(isEventLogStarted)
  if (shiftDone || isShiftLogStarted(input.odometer_start, input.odometer_end) || anyEventStarted) {
    return 'draft'
  }
  return 'in_progress'
}

export function shiftRecordLogStatus(shift: {
  vehicle_type: ShiftVehicleType | null
  odometer_start: number | null
  odometer_end: number | null
  ends_at?: string | null
  born_events?: ReadonlyArray<{
    status: EventStatus
    police_event_id: string | null
    treatment_detail: string | null
    treatment_notes: string | null
    road_id?: string | null
    location?: string | null
    on_site_patrol?: string | null
    emergency_means?: boolean
    treated?: ReadonlyArray<{ quantity?: number | null }> | null
    treated_plates?: ReadonlyArray<unknown> | null
  }>
}, now: Date = new Date()): ShiftStatus {
  return deriveShiftLogStatus(
    {
      vehicle_type: shift.vehicle_type,
      odometer_start: shift.odometer_start,
      odometer_end: shift.odometer_end,
      ends_at: shift.ends_at,
      events: (shift.born_events ?? []).map(eventToLogSnapshot),
    },
    now,
  )
}

/** A ניידת shift that closed without a reading still offers its crew to add the kilometres. */
export function offersOptionalOdometer(
  shift: Parameters<typeof shiftRecordLogStatus>[0] & { shift_date: string; ends_at: string | null },
  now: Date = new Date(),
): boolean {
  return (
    shiftRecordLogStatus(shift, now) === 'closed' &&
    !isShiftFullyLogged(shift.odometer_start, shift.odometer_end) &&
    !crewEditExpired(shift, now)
  )
}
