import { useState } from 'react'
import { listShiftEvents } from '../../lib/shiftListEvents'
import type { ShiftBornEventSummary } from '../../lib/shifts'
import {
  SHIFT_REOPEN_BODY,
  SHIFT_REOPEN_CONFIRM,
  SHIFT_REOPEN_DAYS_LABEL,
  SHIFT_REOPEN_DEFAULT_DAYS,
  SHIFT_REOPEN_DONE,
  SHIFT_REOPEN_EVENTS_HEADING,
  SHIFT_REOPEN_EVENTS_HINT,
  SHIFT_REOPEN_MAX_DAYS,
  SHIFT_REOPEN_MIN_DAYS,
  SHIFT_REOPEN_TITLE,
  chosenReopenEventIds,
  reopenDialogEvents,
  reopenShiftForCrew,
  unfinishedEventsNote,
  validReopenDays,
} from '../../lib/shiftReopen'
import { Button } from '../ui/Button'
import { Checkbox } from '../ui/Checkbox'
import { Dialog } from '../ui/Dialog'
import { TextField } from '../ui/TextField'
import { useToast } from '../ui/Toast'

type ShiftReopenDialogProps = {
  shift: {
    id: string
    born_events?: ShiftBornEventSummary[] | ShiftBornEventSummary | null
  }
  onClose: () => void
  /** Called after the window or an event changed, so the page reads the shift again. */
  onReopened: () => void
}

/** Days and events to reopen. Mount it to open it, so each opening starts from the defaults. */
export function ShiftReopenDialog({ shift, onClose, onReopened }: ShiftReopenDialogProps) {
  const { show } = useToast()
  const [days, setDays] = useState(String(SHIFT_REOPEN_DEFAULT_DAYS))
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const bornEvents = listShiftEvents(shift.born_events)
  const dialogEvents = reopenDialogEvents(bornEvents)
  const unfinishedNote = unfinishedEventsNote(bornEvents)
  const dayCount = Number(days)
  const daysValid = days.trim() !== '' && validReopenDays(dayCount)

  function toggleEvent(eventId: string, checked: boolean) {
    setTicked((current) => {
      const next = new Set(current)
      if (checked) next.add(eventId)
      else next.delete(eventId)
      return next
    })
  }

  async function confirmReopen() {
    if (!daysValid) return
    setBusy(true)
    setError(null)
    const result = await reopenShiftForCrew({
      shiftId: shift.id,
      days: dayCount,
      eventIds: chosenReopenEventIds(dialogEvents, ticked),
    })
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    show(SHIFT_REOPEN_DONE, 'done')
    onClose()
    onReopened()
  }

  return (
    <Dialog
      open
      title={SHIFT_REOPEN_TITLE}
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            ביטול
          </Button>
          <Button
            loading={busy}
            loadingLabel="פותח…"
            disabled={!daysValid}
            onClick={() => void confirmReopen()}
          >
            {SHIFT_REOPEN_CONFIRM}
          </Button>
        </>
      }
    >
      <div className="stack-4">
        <p className="t-body">{SHIFT_REOPEN_BODY}</p>
        {unfinishedNote ? <p className="t-body">{unfinishedNote}</p> : null}
        <TextField
          label={SHIFT_REOPEN_DAYS_LABEL}
          numeric
          inputMode="numeric"
          value={days}
          min={SHIFT_REOPEN_MIN_DAYS}
          max={SHIFT_REOPEN_MAX_DAYS}
          maxLength={2}
          onChange={(event) => setDays(event.target.value.replace(/\D/g, ''))}
          error={
            days.trim() !== '' && !daysValid
              ? `יש להזין מספר בין ${SHIFT_REOPEN_MIN_DAYS} ל־${SHIFT_REOPEN_MAX_DAYS}`
              : undefined
          }
        />
        {dialogEvents.length > 0 ? (
          <div className="stack-3">
            <h3 className="t-section">{SHIFT_REOPEN_EVENTS_HEADING}</h3>
            <p className="t-caption text-muted">{SHIFT_REOPEN_EVENTS_HINT}</p>
            {dialogEvents.map((event) => (
              <Checkbox
                key={event.id}
                id={`shift-reopen-event-${event.id}`}
                label={event.note ? `${event.label} · ${event.note}` : event.label}
                checked={ticked.has(event.id)}
                disabled={!event.selectable || busy}
                onChange={(checked) => toggleEvent(event.id, checked)}
              />
            ))}
          </div>
        ) : null}
        {error ? (
          <p className="t-body field__hint--error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Dialog>
  )
}
