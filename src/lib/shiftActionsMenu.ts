import type { ShiftDeleteAccess } from './shiftDelete'
import { SHIFT_REOPEN_BUTTON, SHIFT_REOPEN_CLOSE_BUTTON } from './shiftReopen'
import type { ShiftPhase } from './shiftWindow'

export type ShiftMenuActionId = 'edit' | 'new_event' | 'reopen' | 'end_reopen' | 'delete'

export type ShiftMenuAction = {
  id: ShiftMenuActionId
  label: string
  danger?: boolean
  disabled?: boolean
  /** Why a disabled action cannot be used. */
  hint?: string
}

type ShiftMenuAccess = {
  canEdit: boolean
  /** Only when "אירוע חדש" is not already a button on the page. */
  canCreateEvent: boolean
  canReopen: boolean
  canEndReopen: boolean
  deleteAccess: ShiftDeleteAccess
}

/** The ⋮ menu of a shift. An empty list means there is no menu to show. */
export function shiftMenuActions(access: ShiftMenuAccess): ShiftMenuAction[] {
  const actions: ShiftMenuAction[] = []
  if (access.canEdit) actions.push({ id: 'edit', label: 'עריכת המשמרת' })
  if (access.canCreateEvent) actions.push({ id: 'new_event', label: 'אירוע חדש' })
  if (access.canReopen) actions.push({ id: 'reopen', label: SHIFT_REOPEN_BUTTON })
  if (access.canEndReopen) actions.push({ id: 'end_reopen', label: SHIFT_REOPEN_CLOSE_BUTTON })
  if (access.deleteAccess.kind !== 'hidden') {
    const blockedReason =
      access.deleteAccess.kind === 'blocked' ? access.deleteAccess.reason : undefined
    actions.push({
      id: 'delete',
      label: 'מחיקת המשמרת',
      danger: true,
      disabled: blockedReason !== undefined,
      hint: blockedReason,
    })
  }
  return actions
}

/**
 * Opening an event is the main act of a shift that starts soon or runs, and of the crew that
 * still documents it, so there it stays a button. Once the shift is closed, a manager finds
 * it in the ⋮ menu.
 */
export function showsNewShiftEventButton(input: {
  canCreateEvent: boolean
  phase: ShiftPhase
  manages: boolean
}): boolean {
  return input.canCreateEvent && (input.phase !== 'closed' || !input.manages)
}
