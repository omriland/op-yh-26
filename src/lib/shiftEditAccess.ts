import type { AppRole } from './auth'
import { canEditShiftByDate } from './shifts'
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
}): boolean {
  if (input.manages) return true
  if (crewCanEdit(input.phase)) return false
  return input.viewerAssigned && canEditShiftByDate(input.shiftDate)
}
