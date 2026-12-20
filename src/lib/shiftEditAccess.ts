import type { AppRole } from './auth'
import { canEditShiftByDate } from './shifts'
import { crewEditExpired, jerusalemDateOf, SHIFT_CREW_EDIT_EXPIRED_MESSAGE } from './shiftCrewEditLimit'
import { reopenWindowOpen } from './shiftReopenWindow'
import { crewCanEdit, type ShiftPhase } from './shiftWindow'

export function canManageShifts(roles: readonly AppRole[]): boolean {
  return roles.some((role) => role === 'admin' || role === 'shift_lead' || role === 'super_admin')
}

export function canCreateShift(roles: readonly AppRole[]): boolean {
  return roles.some((role) => role === 'admin' || role === 'shift_lead')
}

/**
 * A crew member sees עריכה on the shift screen once the live window is over and until the
 * 30 days end. While a super admin's reopen is open they see it at any time from the shift date,
 * also during the shift and the 48 hours after it, when the live screen hides it.
 */
export function shiftEditButtonVisible(input: {
  manages: boolean
  viewerAssigned: boolean
  shiftDate: string
  phase: ShiftPhase
  endsAt: string | null
  reopenedUntil?: string | null
  now: Date
}): boolean {
  if (input.manages) return true
  const reopened = reopenWindowOpen(input.reopenedUntil, input.now)
  if (crewCanEdit(input.phase) && !reopened) return false
  return (
    input.viewerAssigned &&
    canEditShiftByDate(input.shiftDate, jerusalemDateOf(input.now)) &&
    !crewEditExpired(
      { shift_date: input.shiftDate, ends_at: input.endsAt, crew_reopened_until: input.reopenedUntil },
      input.now,
    )
  )
}

export function shiftEditLockedMessage(input: {
  manages: boolean
  viewerAssigned: boolean
  shiftDate: string
  endsAt: string | null
  reopenedUntil?: string | null
  now: Date
}): string | null {
  if (input.manages || !input.viewerAssigned) return null
  const expired = crewEditExpired(
    { shift_date: input.shiftDate, ends_at: input.endsAt, crew_reopened_until: input.reopenedUntil },
    input.now,
  )
  return expired ? SHIFT_CREW_EDIT_EXPIRED_MESSAGE : null
}
