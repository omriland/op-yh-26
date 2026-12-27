import { formatNumber } from './format'
import { odometerUnitOf, type OdometerUnit } from '../../supabase/functions/_shared/odometerUnit'

/**
 * Vehicles that count miles. A saved reading is the number the odometer shows, in the unit
 * saved next to it. Every total_km is km. The database converts what it saves; this file
 * converts what the screens show. Same factor and rounding as public.odometer_trip_km() in
 * supabase/migrations/20261228090000_vehicle_odometer_unit.sql. Change both together.
 */
const KM_PER_100_MILES = 161

export const ODOMETER_UNIT_OPTIONS: { value: OdometerUnit; label: string }[] = [
  { value: 'km', label: 'ק״מ' },
  { value: 'mi', label: 'מייל' },
]

export const ODOMETER_UNIT_ADMIN_HINT =
  'רכב שמד האוץ שלו נספר במייל: המתנדב מקליד מיילים והמערכת ממירה לק״מ. שינוי היחידה לא משנה דיווחים שהושלמו, אלא אם פותחים אותם מחדש.'

export const MILES_VEHICLE_FILL_HINT =
  'הרכב הזה נספר במייל. הקלידו את המספר שמופיע במד האוץ, וההמרה לק״מ אוטומטית.'

/** Whole km. Multiplies before dividing, so 50 miles are exactly 80.5 and round to 81. */
export function milesToKm(miles: number): number {
  return Math.round((miles * KM_PER_100_MILES) / 100)
}

/** The distance in km. A reversed pair gives a negative number, as before miles. */
export function tripKm(
  start: number | null | undefined,
  end: number | null | undefined,
  unit: OdometerUnit,
): number | null {
  if (start == null || end == null) return null
  return unit === 'mi' ? milesToKm(end - start) : end - start
}

/**
 * Both readings in km, for screens that never show miles. The end is the start plus the
 * trip, so the two numbers always differ by exactly the approved distance.
 */
export function odometerReadingsInKm(
  start: number | null,
  end: number | null,
  unit: OdometerUnit,
): { start: number | null; end: number | null } {
  if (unit === 'km') return { start, end }
  const startKm = start == null ? null : milesToKm(start)
  const trip = tripKm(start, end, unit)
  if (startKm != null && trip != null) return { start: startKm, end: startKm + trip }
  return { start: startKm, end: end == null ? null : milesToKm(end) }
}

/** Labels of the two fields a person types into. */
export function odometerFieldLabels(unit: OdometerUnit): { start: string; end: string } {
  const suffix = unit === 'mi' ? ' (מייל)' : ''
  return { start: `מד אוץ התחלה${suffix}`, end: `מד אוץ סיום${suffix}` }
}

/** Under a computed km field: how many miles were typed. Empty without both readings. */
export function convertedFromMilesHint(
  start: number | null,
  end: number | null,
): string | undefined {
  if (start == null || end == null) return undefined
  return `הומר מ־${formatNumber(end - start)} מייל`
}

type ShiftCar = { vehicle_type: string; personal_vehicle_id: string | null }

export type SavedShiftOdometer = ShiftCar & {
  odometer_start: number | null
  odometer_end: number | null
  odometer_unit: OdometerUnit
}

/**
 * The unit the shift's readings will be saved in. Mirrors set_shift_odometer_unit() in the
 * database: a documented shift keeps its unit while it is corrected, anything else follows
 * the private car. To change the unit of a documented shift, save it without readings first.
 */
export function shiftOdometerUnit(
  draft: ShiftCar,
  privateCarUnit: OdometerUnit | null,
  saved: SavedShiftOdometer | null,
): OdometerUnit {
  if (draft.vehicle_type !== 'personal') return 'km'
  const sameCar =
    saved?.vehicle_type === 'personal' && saved.personal_vehicle_id === draft.personal_vehicle_id
  const documented = saved?.odometer_start != null && saved.odometer_end != null
  if (sameCar && documented) return saved.odometer_unit
  return privateCarUnit ?? (sameCar ? saved.odometer_unit : 'km')
}

export { odometerUnitOf, type OdometerUnit }
