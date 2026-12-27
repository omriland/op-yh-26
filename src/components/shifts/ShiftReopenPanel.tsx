import { useState } from 'react'
import { useAuth } from '../../lib/auth'
import { listShiftEvents } from '../../lib/shiftListEvents'
import type { ShiftBornEventSummary, ShiftVehicleType } from '../../lib/shifts'
import {
  SHIFT_REOPEN_BODY,
  SHIFT_REOPEN_BUTTON,
  SHIFT_REOPEN_CLOSE_BUTTON,
  SHIFT_REOPEN_CLOSE_DONE,
  SHIFT_REOPEN_CONFIRM,
  SHIFT_REOPEN_DAYS_LABEL,
  SHIFT_REOPEN_DEFAULT_DAYS,
  SHIFT_REOPEN_DONE,
  SHIFT_REOPEN_EVENTS_HEADING,
  SHIFT_REOPEN_EVENTS_HINT,
  SHIFT_REOPEN_MAX_DAYS,
  SHIFT_REOPEN_MIN_DAYS,
  SHIFT_REOPEN_TITLE,
  canEndShiftReopen,
  canOfferShiftReopen,
  chosenReopenEventIds,
  closeShiftReopen,
  reopenDialogEvents,
  reopenShiftForCrew,
  reopenWindowOpen,
  shiftReopenLine,
  unfinishedEventsNote,
  validReopenDays,
} from '../../lib/shiftReopen'
import { crewEditExpired } from '../../lib/shiftCrewEditLimit'
import { shiftRecordLogStatus } from '../../lib/shiftLogStatus'
import { Button } from '../ui/Button'
import { Checkbox } from '../ui/Checkbox'
import { Dialog } from '../ui/Dialog'
import { TextField } from '../ui/TextField'
import { useToast } from '../ui/Toast'

type ShiftReopenPanelProps = {
  shift: {
    id: string
    shift_date: string
    vehicle_type: ShiftVehicleType
    ends_at: string | null
    odometer_start: number | null
    odometer_end: number | null
    born_events?: ShiftBornEventSummary[] | ShiftBornEventSummary | null
  }
  reopenedUntil: string | null
  /** Called after the window or an event changed, so the page reads the shift again. */
  onChanged: () => void
}

/**
 * The reopen line for everyone who sees the shift, and the buttons of a מנהל or מנהל־על.
 * The stamp is not written here: it follows the events and the odometers by itself.
 */
export function ShiftReopenPanel({ shift, reopenedUntil, onChanged }: ShiftReopenPanelProps) {
  const { roles } = useAuth()
  const { show } = useToast()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [days, setDays] = useState(String(SHIFT_REOPEN_DEFAULT_DAYS))
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const now = new Date()
  const bornEvents = listShiftEvents(shift.born_events)
  const logStatus = shiftRecordLogStatus({
    vehicle_type: shift.vehicle_type,
    ends_at: shift.ends_at,
    odometer_start: shift.odometer_start,
    odometer_end: shift.odometer_end,
    born_events: bornEvents,
  })
  const open = reopenWindowOpen(reopenedUntil, now)
  const offer = canOfferShiftReopen({
    roles,
    logStatus,
    windowOpen: open,
    crewDaysPassed: crewEditExpired({ shift_date: shift.shift_date, ends_at: shift.ends_at }, now),
  })
  const mayEnd = canEndShiftReopen(roles, reopenedUntil, now)
  const dialogEvents = reopenDialogEvents(bornEvents)
  const unfinishedNote = unfinishedEventsNote(bornEvents)
  const dayCount = Number(days)
  const daysValid = days.trim() !== '' && validReopenDays(dayCount)

  if (!open && !offer) return null

  function openDialog() {
    setDays(String(SHIFT_REOPEN_DEFAULT_DAYS))
    setTicked(new Set())
    setError(null)
    setDialogOpen(true)
  }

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
    setDialogOpen(false)
    show(SHIFT_REOPEN_DONE, 'done')
    onChanged()
  }

  async function endReopen() {
    setBusy(true)
    const result = await closeShiftReopen(shift.id)
    setBusy(false)
    if (!result.ok) {
      show(result.error, 'alert')
      return
    }
    show(SHIFT_REOPEN_CLOSE_DONE, 'done')
    onChanged()
  }

  return (
    <div className="stack-3">
      {open && reopenedUntil ? (
        <p className="banner banner--info t-body" role="status">
          {shiftReopenLine(reopenedUntil)}
        </p>
      ) : null}

      {offer || mayEnd ? (
        <div className="detail__actions">
          {offer ? (
            <Button variant="secondary" onClick={openDialog}>
              {SHIFT_REOPEN_BUTTON}
            </Button>
          ) : null}
          {mayEnd ? (
            <Button variant="ghost" loading={busy} onClick={() => void endReopen()}>
              {SHIFT_REOPEN_CLOSE_BUTTON}
            </Button>
          ) : null}
        </div>
      ) : null}

      <Dialog
        open={dialogOpen}
        title={SHIFT_REOPEN_TITLE}
        onClose={() => !busy && setDialogOpen(false)}
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setDialogOpen(false)}>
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
    </div>
  )
}
