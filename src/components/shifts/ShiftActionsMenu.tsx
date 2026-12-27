import { useState } from 'react'
import { useAuth } from '../../lib/auth'
import { shiftMenuActions, type ShiftMenuActionId } from '../../lib/shiftActionsMenu'
import { crewEditExpired } from '../../lib/shiftCrewEditLimit'
import type { ShiftDeleteAccess } from '../../lib/shiftDelete'
import { shiftRecordLogStatus } from '../../lib/shiftLogStatus'
import {
  SHIFT_REOPEN_CLOSE_DONE,
  canEndShiftReopen,
  canOfferShiftReopen,
  closeShiftReopen,
  reopenWindowOpen,
} from '../../lib/shiftReopen'
import type { ShiftDetail } from '../../lib/shifts'
import { OverflowMenu } from '../ui/OverflowMenu'
import { useToast } from '../ui/Toast'
import { ShiftReopenDialog } from './ShiftReopenDialog'

type ShiftActionsMenuProps = {
  shift: ShiftDetail
  reopenedUntil: string | null
  canEdit: boolean
  /** Only when "אירוע חדש" is not already a button on the page. */
  canCreateEvent: boolean
  deleteAccess: ShiftDeleteAccess
  onEdit: () => void
  onNewEvent: () => void
  onAskDelete: () => void
  /** Called after the reopen window or an event changed, so the page reads the shift again. */
  onReopenChanged: () => void
}

/** Two changes to the window at once would race, so both wait while one is being saved. */
function changesReopenWindow(actionId: ShiftMenuActionId): boolean {
  return actionId === 'reopen' || actionId === 'end_reopen'
}

/** The ⋮ beside the stamp: everything a manager can do with the shift itself. */
export function ShiftActionsMenu({
  shift,
  reopenedUntil,
  canEdit,
  canCreateEvent,
  deleteAccess,
  onEdit,
  onNewEvent,
  onAskDelete,
  onReopenChanged,
}: ShiftActionsMenuProps) {
  const { roles } = useAuth()
  const { show } = useToast()
  const [menuOpen, setMenuOpen] = useState(false)
  const [reopenDialogOpen, setReopenDialogOpen] = useState(false)
  const [endingReopen, setEndingReopen] = useState(false)

  const now = new Date()
  const actions = shiftMenuActions({
    canEdit,
    canCreateEvent,
    canReopen: canOfferShiftReopen({
      roles,
      logStatus: shiftRecordLogStatus(shift),
      windowOpen: reopenWindowOpen(reopenedUntil, now),
      crewDaysPassed: crewEditExpired(shift, now),
    }),
    canEndReopen: canEndShiftReopen(roles, reopenedUntil, now),
    deleteAccess,
  })
  if (actions.length === 0) return null

  async function endReopen() {
    setEndingReopen(true)
    const result = await closeShiftReopen(shift.id)
    setEndingReopen(false)
    if (!result.ok) {
      show(result.error, 'alert')
      return
    }
    show(SHIFT_REOPEN_CLOSE_DONE, 'done')
    onReopenChanged()
  }

  const handlers: Record<ShiftMenuActionId, () => void> = {
    edit: onEdit,
    new_event: onNewEvent,
    reopen: () => setReopenDialogOpen(true),
    end_reopen: () => void endReopen(),
    delete: onAskDelete,
  }

  return (
    <>
      <OverflowMenu
        open={menuOpen}
        onOpenChange={setMenuOpen}
        label="פעולות במשמרת"
        items={actions.map((action) => ({
          label: action.label,
          danger: action.danger,
          disabled: action.disabled || (endingReopen && changesReopenWindow(action.id)),
          hint: action.hint,
          onSelect: handlers[action.id],
        }))}
      />
      {reopenDialogOpen ? (
        <ShiftReopenDialog
          shift={shift}
          onClose={() => setReopenDialogOpen(false)}
          onReopened={onReopenChanged}
        />
      ) : null}
    </>
  )
}
