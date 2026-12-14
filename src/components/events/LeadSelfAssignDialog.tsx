import { useEffect, useState } from 'react'
import { Button } from '../ui/Button'
import { AlertDialog } from '../ui/AlertDialog'
import {
  canConfirmLeadSelfAssign,
  type LeadSelfAssignMode,
} from '../../lib/leadSelfAssign'
import type { ShiftLeadCandidate } from '../../lib/eventShiftLeads'

const DIALOG_TITLE = 'השתבצות ככונן'
const DIALOG_BODY =
  'כדי להשתבץ ככונן באירוע הזה, תוסר/י מתפקיד האחמ״ש באירוע. לאחר מכן לא תוכל/י לערוך את פרטי האירוע.'
const PICKER_LEGEND = 'בחר/י אחמ״ש ראשי חדש לאירוע'
const CONFIRM_LABEL = 'הסרה מאחמ״ש והשתבצות'
const CANCEL_LABEL = 'ביטול'
const SECONDARY_TAG = 'אחמ״ש משני באירוע'

function mainStaysText(mainLeadName: string): string {
  return `האחמ״ש הראשי (${mainLeadName}) נשאר ללא שינוי.`
}

type LeadSelfAssignDialogProps = {
  open: boolean
  mode: LeadSelfAssignMode
  candidates: readonly ShiftLeadCandidate[]
  /** Ids of the event's secondaries, tagged in the list. */
  secondaryIds: readonly string[]
  /** Pre-selected when the dialog opens: the earliest-added secondary, or none. */
  defaultChosenId: string | null
  /** Shown when the main lead stays the same (secondary mode). */
  mainLeadName: string
  busy: boolean
  onConfirm: (newMainId: string | null) => void
  onCancel: () => void
}

export function LeadSelfAssignDialog({
  open,
  mode,
  candidates,
  secondaryIds,
  defaultChosenId,
  mainLeadName,
  busy,
  onConfirm,
  onCancel,
}: LeadSelfAssignDialogProps) {
  const [chosenId, setChosenId] = useState<string | null>(defaultChosenId)

  useEffect(() => {
    if (open) setChosenId(defaultChosenId)
  }, [open, defaultChosenId])

  const showsPicker = mode === 'main-pick' || mode === 'main-promote'
  const canConfirm = canConfirmLeadSelfAssign({ mode, chosenId, candidates })
  const focusedId = chosenId ?? candidates[0]?.id ?? null

  function confirm() {
    onConfirm(showsPicker ? chosenId : null)
  }

  return (
    <AlertDialog
      open={open}
      status="warning"
      title={DIALOG_TITLE}
      busy={busy}
      onClose={onCancel}
      footer={
        <>
          <Button onClick={confirm} disabled={!canConfirm} loading={busy}>
            {CONFIRM_LABEL}
          </Button>
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            {CANCEL_LABEL}
          </Button>
        </>
      }
    >
      <p className="t-body text-secondary">{DIALOG_BODY}</p>
      {mode === 'secondary-leaves' ? (
        <p className="t-body text-secondary">{mainStaysText(mainLeadName)}</p>
      ) : null}
      {showsPicker ? (
        <fieldset className="lead-self-assign__picker">
          <legend className="t-body-strong">{PICKER_LEGEND}</legend>
          <div className="lead-self-assign__list">
            {candidates.map((person) => {
              const inputId = `lead-self-assign-${person.id}`
              return (
                <div key={person.id} className="lead-self-assign__row">
                  <input
                    id={inputId}
                    type="radio"
                    name="lead-self-assign-new-main"
                    checked={chosenId === person.id}
                    autoFocus={person.id === focusedId}
                    onChange={() => setChosenId(person.id)}
                  />
                  <label htmlFor={inputId}>
                    <span className="t-body">{person.full_name}</span>
                    {secondaryIds.includes(person.id) ? (
                      <span className="lead-self-assign__tag">{SECONDARY_TAG}</span>
                    ) : null}
                  </label>
                </div>
              )
            })}
          </div>
        </fieldset>
      ) : null}
    </AlertDialog>
  )
}
