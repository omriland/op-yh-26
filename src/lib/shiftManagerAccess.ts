import type { AppRole } from './auth'

/**
 * Mirrors the database helper has_shift_manager_powers(): the shift powers that used to be
 * super admin only. Every מנהל has them too. Shift screens only; regular events keep
 * their own rules.
 */
export function hasShiftManagerPowers(roles: readonly AppRole[]): boolean {
  return (
    roles.includes('shift_manager') || roles.includes('admin') || roles.includes('super_admin')
  )
}

/** Mirrors public.set_shift_born_event_type. */
export function canChangeShiftEventType(roles: readonly AppRole[]): boolean {
  return hasShiftManagerPowers(roles)
}

/**
 * Who sees מחיקה on תיעוד אירוע ממשמרת, the screen a filled shift event opens on.
 * Narrower than the database, which also lets a מנהל call delete_event: Omri chose
 * the מנהל משמרות and the מנהל־על only.
 */
export function canDeleteFilledShiftEvent(roles: readonly AppRole[]): boolean {
  return roles.includes('shift_manager') || roles.includes('super_admin')
}
