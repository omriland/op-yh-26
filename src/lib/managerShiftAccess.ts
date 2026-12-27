import type { AppRole } from './auth'

/**
 * Mirrors the database helper manages_every_shift(): a מנהל and a מנהל־על may always work on
 * a shift, whatever its age and whether or not they are on its crew.
 */
export function managesEveryShift(roles: readonly AppRole[]): boolean {
  return roles.includes('admin') || roles.includes('super_admin')
}

/**
 * Mirrors public.manager_may_write_shift_media: photos of any shift-born event. A cancelled
 * event takes no new photos from anyone.
 */
export function managerMayWriteShiftMedia(
  event: { origin?: string | null; is_cancelled?: boolean | null },
  roles: readonly AppRole[],
): boolean {
  return managesEveryShift(roles) && event.origin === 'shift' && !event.is_cancelled
}
