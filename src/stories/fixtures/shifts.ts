import type { CurrentShift } from '../../lib/currentShift'
import type { ShiftBornEventSummary, ShiftListItem } from '../../lib/shifts'
import type { AvailabilityStatus } from '../../lib/availability'
import type { OwnKmBreakdownState } from '../../lib/useOwnKmBreakdown'

const FILLED_EVENT: ShiftBornEventSummary = {
  id: 'event-done',
  event_date: '2026-03-10',
  police_event_id: '2026-123456',
  status: 'done',
  treatment_detail: 'פינוי פצועים קל',
  treatment_notes: 'הטיפול הושלם בשטח',
  road_id: 'כביש 1',
  location: 'מחלף שער הגיא',
  emergency_means: false,
  event_type: { name: 'תאונה' },
  last_saved: { full_name: 'דנה לוי' },
  treated: [{ id: 'treated-1', quantity: 2 }],
}

const EMPTY_EVENT: ShiftBornEventSummary = {
  id: 'event-empty',
  event_date: '2026-03-10',
  police_event_id: null,
  status: 'draft',
  treatment_detail: null,
  treatment_notes: null,
  road_id: null,
  location: null,
  emergency_means: false,
  event_type: { name: 'תקוע' },
  last_saved: null,
  treated: [],
}

/** No readings yet, so the shift is waiting to be logged. */
export const OPEN_SHIFT: ShiftListItem = {
  id: 'shift-open',
  shift_date: '2026-03-12',
  shift_kind: 'morning',
  vehicle_type: 'patrol_north',
  status: 'in_progress',
  odometer_start: null,
  odometer_end: null,
  starts_at: null,
  ends_at: null,
  personal_vehicle: null,
  shift_lead: { full_name: 'דנה לוי', callsign: 'אלפא 1' },
  responders: [
    { id: 'sr-1', responder_id: 'responder-1' },
    { id: 'sr-2', responder_id: 'responder-2' },
  ],
  linked_events: [],
  born_events: [EMPTY_EVENT],
  last_saved: null,
}

/** Both odometer readings are in and every event is done. */
export const CLOSED_SHIFT: ShiftListItem = {
  id: 'shift-closed',
  shift_date: '2026-03-10',
  shift_kind: 'midday',
  vehicle_type: 'personal',
  status: 'closed',
  odometer_start: 120450,
  odometer_end: 120531,
  starts_at: null,
  ends_at: null,
  personal_vehicle: { plate_number: '1234567' },
  shift_lead: { full_name: 'יוסי מזרחי', callsign: 'בטא 2' },
  responders: [
    { id: 'sr-3', responder_id: 'responder-3' },
    { id: 'sr-4', responder_id: 'responder-4' },
    { id: 'sr-5', responder_id: 'responder-5' },
  ],
  linked_events: [],
  born_events: [FILLED_EVENT],
  last_saved: { full_name: 'דנה לוי' },
}

/** A shift with a start reading only. */
export const PARTIAL_SHIFT: ShiftListItem = {
  ...OPEN_SHIFT,
  id: 'shift-partial',
  odometer_start: 98200,
}

export const SHIFT_WITHOUT_EVENTS: ShiftListItem = {
  ...OPEN_SHIFT,
  id: 'shift-no-events',
  born_events: [],
}

export const SAMPLE_SHIFTS: ShiftListItem[] = [OPEN_SHIFT, PARTIAL_SHIFT, CLOSED_SHIFT]

export const CURRENT_SHIFT: CurrentShift = {
  id: 'shift-current',
  shift_kind: 'morning',
  shift_date: '2026-03-12',
  starts_at: '2026-03-12T05:00:00.000Z',
  ends_at: '2026-03-12T13:00:00.000Z',
  vehicle_type: 'patrol_north',
}

/** A moment inside CURRENT_SHIFT. */
export const CURRENT_SHIFT_NOW = new Date('2026-03-12T08:00:00.000Z')

/** A moment after CURRENT_SHIFT ended, while documenting is still allowed. */
export const CURRENT_SHIFT_FINISHING_NOW = new Date('2026-03-12T16:00:00.000Z')

export const AVAILABILITY_TARGET_AVAILABLE: {
  id: string
  availability: AvailabilityStatus
  available_from: string | null
} = { id: 'responder-1', availability: 'available', available_from: null }

export const AVAILABILITY_TARGET_UNAVAILABLE: typeof AVAILABILITY_TARGET_AVAILABLE = {
  id: 'responder-2',
  availability: 'unavailable',
  available_from: '2099-01-15',
}

export const OWN_KM_READY: OwnKmBreakdownState = {
  status: 'ready',
  breakdown: {
    totalKm: 1240,
    months: [
      { key: '2026-03', label: 'מרץ 2026', km: 410 },
      { key: '2026-02', label: 'פברואר 2026', km: 380 },
      { key: '2026-01', label: 'ינואר 2026', km: 450 },
    ],
    quarters: [{ key: '2026-Q1', label: 'רבעון 1 2026', km: 1240 }],
  },
}

export const OWN_KM_EMPTY: OwnKmBreakdownState = {
  status: 'ready',
  breakdown: { totalKm: 0, months: [], quarters: [] },
}
