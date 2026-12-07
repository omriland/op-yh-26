// Hebrew sample data for the admin, search and map stories. Offline: no Supabase.
import { defaultFuelQuarter, quarterMonthIndexes } from '../../lib/fuelQuarterMath'
import { serializeCardNumbers } from '../../lib/fuelQuarterCards'
import type { SearchChip } from '../../lib/smartSearch'
import type { ArchiveRow, PersonHit } from '../../lib/smartSearchApi'

const MINUTE_MS = 60 * 1000

function minutesAgoIso(minutes: number): string {
  return new Date(Date.now() - minutes * MINUTE_MS).toISOString()
}

export const sampleUsers: PersonHit[] = [
  {
    id: 'user-1',
    full_name: 'דנה לוי',
    callsign: '4120',
    highest_role: 'shift_lead',
    volunteer_status: 'active_volunteer',
    last_active_at: minutesAgoIso(1),
  },
  {
    id: 'user-2',
    full_name: 'יוסי מזרחי',
    callsign: '4133',
    highest_role: 'admin',
    volunteer_status: 'administration',
    last_active_at: minutesAgoIso(9),
  },
  {
    id: 'user-3',
    full_name: 'נועה כהן',
    callsign: '4207',
    highest_role: 'responder',
    volunteer_status: 'basic_training',
    last_active_at: minutesAgoIso(60 * 24 * 3),
  },
  {
    id: 'user-4',
    full_name: 'אבי פרידמן',
    callsign: '4311',
    highest_role: 'responder',
    volunteer_status: 'shifts_only',
    last_active_at: null,
  },
]

export const sampleArchiveRows: ArchiveRow[] = [
  {
    event_fk: 'archive-1',
    event_date: '2019-03-14',
    event_number: '204518',
    road: 'כביש 4',
    location: 'מחלף גהה',
    people: 'דנה לוי, יוסי מזרחי',
    cars: 'מאזדה 3, טויוטה קורולה',
    damage: 'נזק קל בפגוש אחורי',
    found_by: 'כביש 4',
    actions: 'סיוע בשטח',
  },
  {
    event_fk: 'archive-2',
    event_date: '2021-11-02',
    event_number: null,
    road: 'כביש 1',
    location: 'כניסה לירושלים',
    people: 'נועה כהן',
    cars: '',
    damage: '',
    found_by: 'שם כונן',
    actions: '',
  },
  {
    event_fk: 'archive-3',
    event_date: '2023-07-21',
    event_number: '318276',
    road: null,
    location: 'הרצל 12, תל אביב',
    people: '',
    cars: 'קיה פיקנטו',
    damage: 'נזק כבד בדלת ימנית',
    found_by: 'מספר אירוע',
    actions: 'הזמנת גרר',
  },
]

export const sampleSearchChips: SearchChip[] = [
  { key: 'road', label: 'כביש 4', numeric: false },
  { key: 'person', label: 'כונן: דנה לוי', numeric: false },
  { key: 'police_event_id', label: 'אירוע 204518', numeric: true },
  { key: 'dates', label: '01/03/2026–31/03/2026', numeric: true },
]

export const sampleCardNumbers = serializeCardNumbers(['7001234', '7001235'])

const FUEL_PROFILES = [
  { id: 'fuel-1', full_name: 'דנה לוי', callsign: '4120', active: true },
  { id: 'fuel-2', full_name: 'יוסי מזרחי', callsign: '4133', active: true },
  { id: 'fuel-3', full_name: 'נועה כהן', callsign: '4207', active: true },
  { id: 'fuel-4', full_name: 'אבי פרידמן', callsign: '4311', active: false },
]

type FuelTrip = { responderId: string; monthSlot: 0 | 1 | 2; km: number; frozen?: boolean }

const FUEL_TRIPS: FuelTrip[] = [
  { responderId: 'fuel-1', monthSlot: 0, km: 240 },
  { responderId: 'fuel-1', monthSlot: 1, km: 310 },
  { responderId: 'fuel-1', monthSlot: 2, km: 150 },
  { responderId: 'fuel-2', monthSlot: 0, km: 95 },
  { responderId: 'fuel-2', monthSlot: 2, km: 420 },
  { responderId: 'fuel-3', monthSlot: 1, km: 180 },
  { responderId: 'fuel-3', monthSlot: 2, km: 75, frozen: true },
  { responderId: 'fuel-4', monthSlot: 0, km: 60 },
]

const FUEL_SAVED_CARDS = [
  { responder_id: 'fuel-1', cards: 2, card_numbers: sampleCardNumbers, remaining_km: 120 },
  { responder_id: 'fuel-2', cards: 1, card_numbers: '', remaining_km: -40 },
]

function tripToParticipation(trip: FuelTrip, year: number, firstMonth: number) {
  return {
    responder_id: trip.responderId,
    event_id: `event-${trip.responderId}-${trip.monthSlot}`,
    status: 'done',
    total_km: trip.km,
    frozen_over_60km: Boolean(trip.frozen),
    frozen_suspicious_duplicate: false,
    events: {
      created_at: new Date(year, firstMonth - 1 + trip.monthSlot, 10, 12).toISOString(),
      status: 'closed',
      origin: 'manual',
      frozen_over_60km: false,
      frozen_suspicious_duplicate: false,
    },
  }
}

/**
 * Rows for the offline Supabase mock (see withMockTables). They fall in the
 * current quarter, which is what FuelQuarterWorkbook opens on. A locked quarter
 * also marks the previous quarter locked, because the mock ignores filters.
 */
export function buildFuelQuarterTables(status: 'draft' | 'locked'): Record<string, unknown[]> {
  const { year, quarter } = defaultFuelQuarter()
  const firstMonth = quarterMonthIndexes(quarter)[0]
  return {
    fuel_quarters: [{ id: 'fuel-quarter-story', status }],
    fuel_quarter_distributions: FUEL_SAVED_CARDS.map((row) => ({ ...row, quarter_id: 'fuel-quarter-story' })),
    fuel_legacy_balances: [],
    profiles: FUEL_PROFILES,
    event_responders: FUEL_TRIPS.map((trip) => tripToParticipation(trip, year, firstMonth)),
    shifts: [],
  }
}
