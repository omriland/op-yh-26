import type { AppRole } from './auth'
import { canEditShiftByDate } from './shifts'
import { crewEditExpired, jerusalemDateOf, SHIFT_CREW_EDIT_EXPIRED_MESSAGE } from './shiftCrewEditLimit'
import { crewCanEdit, type ShiftPhase } from './shiftWindow'

export function canManageShifts(roles: readonly AppRole[]): boolean {
  return roles.some((role) => role === 'admin' || role === 'shift_lead' || role === 'super_admin')
}

export function canCreateShift(roles: readonly AppRole[]): boolean {
  return roles.some((role) => role === 'admin' || role === 'shift_lead')
}

export function shiftEditButtonVisible(input: {
  manages: boolean
  viewerAssigned: boolean
  shiftDate: string
  phase: ShiftPhase
  endsAt: string | null
  now: Date
}): boolean {
  if (input.manages) return true
  if (crewCanEdit(input.phase)) return false
  return (
    input.viewerAssigned &&
    canEditShiftByDate(input.shiftDate, jerusalemDateOf(input.now)) &&
    !crewEditExpired({ shift_date: input.shiftDate, ends_at: input.endsAt }, input.now)
  )
}

export function shiftEditLockedMessage(input: {
  manages: boolean
  viewerAssigned: boolean
  shiftDate: string
  endsAt: string | null
  now: Date
}): string | null {
  if (input.manages || !input.viewerAssigned) return null
  const expired = crewEditExpired({ shift_date: input.shiftDate, ends_at: input.endsAt }, input.now)
  return expired ? SHIFT_CREW_EDIT_EXPIRED_MESSAGE : null
}
