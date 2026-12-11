import type { AppRole } from './auth'
import { hasShiftManagerPowers } from './shiftManagerAccess'

export const PERSONAL_CAR_ODOMETER_ADMIN_ONLY = 'ברכב פרטי רק מנהל או מנהל משמרות מעדכנים את מד האוץ.'

export type ShiftReadings = {
  odometer_start: number | null
  odometer_end: number | null
  total_km: number | null
}

/**
 * Mirrors the database guard: a shift that is, or was just loaded as, a private
 * car has its kilometres set by a מנהל משמרות or an admin only.
 */
export function canEditShiftOdometer(input: {
  roles: readonly AppRole[]
  vehicleType: string | null
  savedVehicleType?: string | null
}): boolean {
  const touchesPrivateCar =
    input.vehicleType === 'personal' || input.savedVehicleType === 'personal'
  if (!touchesPrivateCar) return true
  return hasShiftManagerPowers(input.roles)
}

/** Puts the saved readings back when the person may not change them. */
export function withReadingsKeptWhenReadOnly<T extends ShiftReadings>(
  draft: T,
  savedReadings: ShiftReadings,
  canEditOdometer: boolean,
): T {
  if (canEditOdometer) return draft
  return {
    ...draft,
    odometer_start: savedReadings.odometer_start,
    odometer_end: savedReadings.odometer_end,
    total_km: savedReadings.total_km,
  }
}
