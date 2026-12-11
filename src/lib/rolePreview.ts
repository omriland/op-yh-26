import type { AppRole } from './auth'
import { roleLabel, type AssignableRole } from './appRoles'

export const PREVIEWABLE_ROLES: readonly AssignableRole[] = [
  'responder',
  'shift_lead',
  'shift_manager',
  'admin',
]

export function parseRolePreviewRole(value: unknown): AssignableRole | null {
  return PREVIEWABLE_ROLES.find((role) => role === value) ?? null
}

export function canStartRolePreview(input: {
  actualRoles: readonly AppRole[]
  impersonating: boolean
  previewing: boolean
}): boolean {
  return (
    input.actualRoles.includes('super_admin') &&
    !input.impersonating &&
    !input.previewing
  )
}

export function effectiveRoles(
  actualRoles: readonly AppRole[],
  previewRole: AssignableRole | null,
): AppRole[] {
  if (!previewRole) return [...actualRoles]
  // A מנהל משמרות is always an אחמ״ש and a מתנדב too, so the preview shows their screens.
  if (previewRole === 'shift_manager') return ['shift_manager', 'shift_lead', 'responder']
  return [previewRole]
}

export function rolePreviewLabel(role: AssignableRole): string {
  return roleLabel(role)
}
