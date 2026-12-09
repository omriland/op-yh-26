import type { AppRole } from './auth'

export const PERSONAL_CAR_ODOMETER_ADMIN_ONLY = 'ברכב פרטי רק מנהל מעדכן את מד האוץ.'

export function canEditShiftOdometer(input: {
  roles: readonly AppRole[]
  vehicleType: string | null
}): boolean {
  if (input.vehicleType !== 'personal') return true
  return input.roles.includes('admin') || input.roles.includes('super_admin')
}
