import { isShiftBornEventEmpty, type ShiftBornEventSnapshot } from './shiftBornEvents'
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
 * end of the shift (see deriveShiftLogStatus).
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
 * Without both readings, a shift with hours is not closed before `ends_at`: more events
 * may still come. Only the screens wait like this. The stored status has no clock.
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

  const hoursStillRunning = input.ends_at != null && now < new Date(input.ends_at)
  const closesWithoutOdometer =
    isShiftOdometerOptional(input.vehicle_type) && input.events.length > 0 && !hoursStillRunning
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
