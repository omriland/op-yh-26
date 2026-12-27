import { useEffect, useState, type ReactNode } from 'react'
import { ChevronRight, ClipboardList } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { listShiftEvents } from '../lib/shiftListEvents'
import { lastSavedByLabel, policeEventLabel, SHIFT_BORN_TYPE_MARK } from '../lib/shiftBornEvents'
import {
  fetchShiftDetail,
  SHIFT_KIND_LABELS,
  VEHICLE_TYPE_LABELS,
  type ShiftBornEventSummary,
  type ShiftDetail,
} from '../lib/shifts'
import { odometerReadingsInKm, odometerUnitOf } from '../lib/odometerUnit'
import { managesEveryShift } from '../lib/managerShiftAccess'
import { shiftEditButtonVisible, shiftEditLockedMessage } from '../lib/shiftEditAccess'
import { deleteShift, deleteShiftAsLead } from '../lib/shiftForm'
import { getShiftDeleteAccess } from '../lib/shiftDelete'
import { showsNewShiftEventButton } from '../lib/shiftActionsMenu'
import { shiftRecordLogStatus } from '../lib/shiftLogStatus'
import { formatDate, formatNumber, formatPlate, monoClass } from '../lib/format'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { AlertDialog } from '../components/ui/AlertDialog'
import { EmptyState } from '../components/ui/EmptyState'
import { Ledger, LedgerRow } from '../components/ui/Ledger'
import { Skeleton } from '../components/ui/Skeleton'
import { StampChip } from '../components/ui/StampChip'
import { ON_SITE_PATROL_LABEL } from '../lib/onSitePatrol'
import {
  canCreateShiftEvent,
  crewCanEdit,
  isShiftEventWindowOpen,
  isShiftEventWindowOpenFor,
  shiftWindowPhase,
  type ShiftPhase,
} from '../lib/shiftWindow'
import { canDeleteShiftEvent } from '../lib/currentShift'
import { isShiftBornEventEmpty } from '../lib/shiftBornEvents'
import { supabase } from '../lib/supabase'
import { NewShiftEventSheet } from '../components/shifts/NewShiftEventSheet'
import { ShiftActionsMenu } from '../components/shifts/ShiftActionsMenu'
import { ShiftReopenNotice } from '../components/shifts/ShiftReopenNotice'
import { useShiftReopenedUntil } from '../components/shifts/useShiftReopenedUntil'
import { shiftStamp } from '../lib/status'
import {
  CANCEL_BLOCKED_TREATED_REASON,
  cancelShiftEvent,
  shiftEventCancelControl,
  shiftEventListStamp,
} from '../lib/shiftEventCancel'
import { EventFrozenMark } from '../components/events/EventFrozenMark'
import { useFreezeViewer } from '../lib/freezeViewer'
import { useToast } from '../components/ui/Toast'
import { HoverTip } from '../components/ui/HoverTip'

type ShiftDetailPageProps = {
  shiftId: string
  canManage: boolean
  isAdmin: boolean
  onBack: () => void
  onEdit: () => void
  onDeleted: () => void
  onOpenEvent?: (eventId: string) => void
}

function bornSnapshot(event: ShiftBornEventSummary) {
  return {
    status: event.status,
    police_event_id: event.police_event_id,
    treatment_detail: event.treatment_detail,
    treatment_notes: event.treatment_notes,
    road_id: event.road_id,
    location: event.location,
    on_site_patrol: event.on_site_patrol,
    emergency_means: event.emergency_means,
    treated_count: (event.treated?.length ?? 0) + (event.treated_plates?.length ?? 0),
  }
}

const ISRAEL_TIME_FORMAT = new Intl.DateTimeFormat('he-IL', {
  timeZone: 'Asia/Jerusalem',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

function israelTime(iso: string): string {
  return ISRAEL_TIME_FORMAT.format(new Date(iso))
}

function timeLeftLabel(endsAt: string, now: Date): string {
  const minutes = Math.max(0, Math.round((new Date(endsAt).getTime() - now.getTime()) / 60000))
  const hours = Math.floor(minutes / 60)
  return `נותרו ${hours}:${String(minutes % 60).padStart(2, '0')} שעות`
}

function liveStamp(shift: ShiftDetail, phase: ShiftPhase) {
  if (phase === 'active') return { label: 'במשמרת', tone: 'pending' as const }
  return shiftStamp(shiftRecordLogStatus(shift), phase)
}

/** Greyed "mark cancelled" for an event with treated vehicles: tooltip on hover or focus, toast on tap. */
function BlockedCancelButton({ eventId }: { eventId: string }) {
  const { show } = useToast()
  const reasonId = `cancel-blocked-${eventId}`
  return (
    <HoverTip text={CANCEL_BLOCKED_TREATED_REASON} mode="always" pinOnClick={false} tabIndex={-1}>
      <Button
        variant="ghost"
        className="event-card__cancel"
        aria-disabled="true"
        aria-describedby={reasonId}
        onClick={() => show(CANCEL_BLOCKED_TREATED_REASON, 'alert')}
      >
        סימון כבוטל
      </Button>
      <span id={reasonId} className="visually-hidden">
        {CANCEL_BLOCKED_TREATED_REASON}
      </span>
    </HoverTip>
  )
}

type LiveShiftScreenProps = {
  shift: ShiftDetail
  phase: ShiftPhase
  bornEvents: ShiftBornEventSummary[]
  canManage: boolean
  canCreateEvent: boolean
  showEdit: boolean
  /** The ⋮ of a manager; the crew keeps its own buttons. */
  actionsMenu: ReactNode
  reopenedUntil: string | null
  freezeViewer: ReturnType<typeof useFreezeViewer>
  onEdit: () => void
  onNewEvent: () => void
  onOpenEvent?: (eventId: string) => void
  onAskDelete: (eventId: string) => void
  onAskCancel: (eventId: string) => void
}

function LiveShiftScreen({
  shift,
  phase,
  bornEvents,
  canManage,
  canCreateEvent,
  showEdit,
  actionsMenu,
  reopenedUntil,
  freezeViewer,
  onEdit,
  onNewEvent,
  onOpenEvent,
  onAskDelete,
  onAskCancel,
}: LiveShiftScreenProps) {
  const now = new Date()
  const eventWindowOpen = isShiftEventWindowOpen({ ...shift, crew_reopened_until: reopenedUntil }, now)
  const kindLabel = SHIFT_KIND_LABELS[shift.shift_kind]
  const hours = `${israelTime(shift.starts_at!)}–${israelTime(shift.ends_at!)}`
  const newestFirst = [...bornEvents].sort((a, b) =>
    (b.created_at ?? '').localeCompare(a.created_at ?? ''),
  )

  return (
    <div className="stack-4">
      <div className="detail__title-row">
        <div>
          <h1 className="t-title">{kindLabel}</h1>
          <p className="t-caption text-muted">
            <span className="mono">{formatDate(shift.shift_date)}</span>
            {' · '}
            <span className="mono">{hours}</span>
            {' · '}
            {VEHICLE_TYPE_LABELS[shift.vehicle_type]}
          </p>
          {phase === 'active' && shift.ends_at ? (
            <p className="t-caption text-muted">{timeLeftLabel(shift.ends_at, now)}</p>
          ) : null}
        </div>
        <span className="detail__title-end">
          <StampChip {...liveStamp(shift, phase)} header />
          {actionsMenu}
        </span>
      </div>

      {showEdit ? (
        <div className="detail__actions">
          <Button variant="secondary" onClick={onEdit}>
            עריכה
          </Button>
        </div>
      ) : null}

      <ShiftReopenNotice reopenedUntil={reopenedUntil} />

      {canCreateEvent ? (
        <Button block onClick={onNewEvent}>
          אירוע חדש
        </Button>
      ) : null}

      <div className="card stack-3">
        <h2 className="t-section">אירועי המשמרת ({newestFirst.length})</h2>
        {newestFirst.length === 0 ? (
          <p className="t-body text-secondary">עוד לא נפתחו אירועים במשמרת.</p>
        ) : (
          <ul className="stack-3">
            {newestFirst.map((event) => {
              const snapshot = bornSnapshot(event)
              const isEmpty = isShiftBornEventEmpty(snapshot)
              const cancelControl = shiftEventCancelControl(event, eventWindowOpen)
              const mayDelete =
                isEmpty &&
                canDeleteShiftEvent({
                  canManage,
                  canCreateEvent,
                  empty: isEmpty,
                  done: event.status === 'done',
                })
              return (
                <li key={event.id}>
                  <div className="event-card event-card--split">
                    <span className="event-card__top">
                      <button
                        type="button"
                        className="event-card__open"
                        onClick={() => onOpenEvent?.(event.id)}
                      >
                        <span className="event-card__type">
                          <EventFrozenMark event={event} viewer={freezeViewer} />
                          <span className="t-body-strong">
                            {event.event_type?.name ?? 'אירוע'} {SHIFT_BORN_TYPE_MARK}
                          </span>
                        </span>
                      </button>
                      {cancelControl === 'enabled' ? (
                        <Button
                          variant="ghost"
                          className="event-card__cancel"
                          onClick={() => onAskCancel(event.id)}
                        >
                          סימון כבוטל
                        </Button>
                      ) : null}
                      {cancelControl === 'blocked_treated' ? (
                        <BlockedCancelButton eventId={event.id} />
                      ) : null}
                      <StampChip {...shiftEventListStamp(snapshot, event.is_cancelled)} />
                    </span>
                    <button
                      type="button"
                      className="event-card__open t-caption text-muted"
                      onClick={() => onOpenEvent?.(event.id)}
                    >
                      {policeEventLabel(event.police_event_id)}
                      {event.location ? ` · ${event.location}` : ''}
                      {event.on_site_patrol?.trim()
                        ? ` · ${ON_SITE_PATROL_LABEL} ${event.on_site_patrol.trim()}`
                        : ''}
                      {event.created_at ? ` · נפתח ב-${israelTime(event.created_at)}` : ''}
                    </button>
                  </div>
                  {mayDelete ? (
                    <Button variant="ghost" onClick={() => onAskDelete(event.id)}>
                      מחיקה
                    </Button>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className="card stack-3">
        <h2 className="t-section">מתנדבים ({shift.responders.length})</h2>
        <ul className="stack-3">
          {shift.responders.map((responder) => {
            const name = responder.profile?.full_name ?? 'מתנדב'
            return (
              <li key={responder.id} className="responder-card__head">
                <Avatar name={name} size="sm" />
                <span className="t-body-strong">{name}</span>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

export function ShiftDetailPage({
  shiftId,
  canManage,
  isAdmin,
  onBack,
  onEdit,
  onDeleted,
  onOpenEvent,
}: ShiftDetailPageProps) {
  const { user, roles } = useAuth()
  const freezeViewer = useFreezeViewer()
  const { show } = useToast()
  const [shift, setShift] = useState<ShiftDetail | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable' | 'error'>('loading')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [reloadCount, setReloadCount] = useState(0)
  const [newEventOpen, setNewEventOpen] = useState(false)
  const [eventToDelete, setEventToDelete] = useState<string | null>(null)
  const [eventDeleteError, setEventDeleteError] = useState<string | null>(null)
  const [eventToCancel, setEventToCancel] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [eventCancelError, setEventCancelError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setState('loading')

    fetchShiftDetail(shiftId)
      .then((row) => {
        if (!active) return
        if (!row) {
          setState('unavailable')
          return
        }
        setShift(row)
        setState('ready')
      })
      .catch(() => {
        if (active) setState('error')
      })

    return () => {
      active = false
    }
  }, [shiftId, reloadCount])

  const reopenedUntil = useShiftReopenedUntil(shiftId, reloadCount)

  const backButton = (
    <div className="detail__back">
      <Button variant="ghost" onClick={onBack} icon={<ChevronRight size={20} strokeWidth={1.75} />}>
        משמרות
      </Button>
    </div>
  )

  if (state === 'unavailable' || state === 'error') {
    return (
      <div>
        {backButton}
        <EmptyState
          icon={<ClipboardList size={40} strokeWidth={1.75} aria-hidden="true" />}
          title={
            state === 'error'
              ? 'טעינת המשמרת נכשלה. בדקו את החיבור ונסו שוב.'
              : 'אין לך הרשאה לצפות במשמרת זו או שהמשמרת אינה קיימת.'
          }
          action={
            <Button variant="secondary" onClick={onBack}>
              חזרה למשמרות
            </Button>
          }
        />
      </div>
    )
  }

  const showingAnotherShift = shift !== null && shift.id !== shiftId
  if (!shift || showingAnotherShift) {
    return (
      <div>
        {backButton}
        <div className="detail__grid" aria-busy="true" aria-label="טוען את פרטי המשמרת">
          <div className="card stack-3">
            {Array.from({ length: 8 }, (_, index) => (
              <Skeleton key={index} height={24} />
            ))}
          </div>
          <div className="stack-4">
            <div className="card stack-3">
              <Skeleton height={32} width="60%" />
              <Skeleton height={24} />
              <Skeleton height={24} />
            </div>
          </div>
        </div>
      </div>
    )
  }

  const kindLabel = SHIFT_KIND_LABELS[shift.shift_kind]
  const vehicleLabel = VEHICLE_TYPE_LABELS[shift.vehicle_type]
  // This page never shows miles: both readings are converted to km.
  const odometerKm = odometerReadingsInKm(
    shift.odometer_start,
    shift.odometer_end,
    odometerUnitOf(shift.odometer_unit),
  )
  const plate =
    shift.vehicle_type === 'personal' && shift.personal_vehicle?.plate_number
      ? formatPlate(shift.personal_vehicle.plate_number)
      : null
  const title = plate ? `${kindLabel} · ${vehicleLabel} · ${plate}` : `${kindLabel} · ${vehicleLabel}`

  const viewerAssigned = Boolean(
    user && shift.responders.some((row) => row.responder_id === user.id),
  )
  const eventTypeCounts = shift.event_type_counts.filter((row) => row.count > 0)
  const bornEvents = listShiftEvents(shift.born_events)
  const savedLabel = lastSavedByLabel(shift.last_saved?.full_name)

  const now = new Date()
  const phase = shiftWindowPhase(shift, now)
  const isLive = crewCanEdit(phase)
  const manages = canManage || isAdmin
  const canEdit = shiftEditButtonVisible({
    manages,
    viewerAssigned,
    shiftDate: shift.shift_date,
    phase,
    endsAt: shift.ends_at,
    reopenedUntil,
    now,
  })
  const editLockedMessage = shiftEditLockedMessage({
    manages,
    viewerAssigned,
    shiftDate: shift.shift_date,
    endsAt: shift.ends_at,
    reopenedUntil,
    now,
  })
  const viewerManagesEveryShift = managesEveryShift(roles)
  const windowShift = { ...shift, crew_reopened_until: reopenedUntil }
  const canCreateEvent = canCreateShiftEvent({
    canManage,
    managesEveryShift: viewerManagesEveryShift,
    viewerAssigned,
    shift: windowShift,
    now,
  })
  const eventWindowOpen = isShiftEventWindowOpenFor(
    { managesEveryShift: viewerManagesEveryShift },
    windowShift,
    now,
  )

  function askDeleteShiftEvent(eventId: string) {
    setEventDeleteError(null)
    setEventToDelete(eventId)
  }

  async function confirmDeleteShiftEvent() {
    if (!eventToDelete) return
    setDeleting(true)
    setEventDeleteError(null)
    const { error } = await supabase.rpc('delete_empty_shift_event', { p_event_id: eventToDelete })
    setDeleting(false)
    if (error) {
      setEventDeleteError(error.message)
      return
    }
    setEventToDelete(null)
    setReloadCount((count) => count + 1)
  }

  function askCancelShiftEvent(eventId: string) {
    setEventCancelError(null)
    setEventToCancel(eventId)
  }

  async function confirmCancelShiftEvent() {
    if (!eventToCancel) return
    setCancelling(true)
    setEventCancelError(null)
    const result = await cancelShiftEvent(eventToCancel)
    setCancelling(false)
    if (!result.ok) {
      setEventCancelError(result.error)
      return
    }
    setEventToCancel(null)
    show('האירוע סומן כבוטל', 'done')
    setReloadCount((count) => count + 1)
  }

  const viewerRole = isAdmin ? 'admin' : roles.includes('shift_lead') ? 'shift_lead' : null
  const deleteAccess = getShiftDeleteAccess({
    viewer: { id: user?.id ?? null, role: viewerRole },
    shift,
    activity: {
      odometerStart: shift.odometer_start,
      odometerEnd: shift.odometer_end,
      shiftBornEvents: shift.born_events.map(bornSnapshot),
      manualLinkedEventCount: shift.linked_events.length,
    },
  })

  async function confirmDeleteShift() {
    setDeleting(true)
    const result = isAdmin ? await deleteShift(shiftId) : await deleteShiftAsLead(shiftId)
    setDeleting(false)
    if (!result.ok) {
      // The refusal usually means someone logged data meanwhile: show the shift as it is now.
      setConfirmDelete(false)
      setReloadCount((count) => count + 1)
      show(result.error, 'alert')
      return
    }
    setConfirmDelete(false)
    show('המשמרת נמחקה', 'done')
    onDeleted()
  }

  const newEventAsButton = showsNewShiftEventButton({ canCreateEvent, phase, manages })
  const actionsMenu = manages ? (
    <ShiftActionsMenu
      shift={shift}
      reopenedUntil={reopenedUntil}
      canEdit={canEdit}
      canCreateEvent={canCreateEvent && !newEventAsButton}
      deleteAccess={isLive ? { kind: 'hidden' } : deleteAccess}
      onEdit={onEdit}
      onNewEvent={() => setNewEventOpen(true)}
      onAskDelete={() => setConfirmDelete(true)}
      onReopenChanged={() => setReloadCount((count) => count + 1)}
    />
  ) : null

  const eventCancelDialog = (
    <AlertDialog
      open={eventToCancel !== null}
      status="danger"
      title="לסמן את האירוע כבוטל?"
      busy={cancelling}
      onClose={() => !cancelling && setEventToCancel(null)}
      footer={
        <>
          <Button
            variant="destructive"
            loading={cancelling}
            loadingLabel="מסמן…"
            onClick={() => void confirmCancelShiftEvent()}
          >
            סימון כבוטל
          </Button>
          <Button variant="secondary" disabled={cancelling} onClick={() => setEventToCancel(null)}>
            חזרה
          </Button>
        </>
      }
    >
      <p className="t-body">
        האירוע יסומן כבוטל ויירשם כהושלם. רק אחמ״ש או מנהל יכולים להסיר את הסימון.
      </p>
      {eventCancelError ? (
        <p className="t-body" role="alert">
          {eventCancelError}
        </p>
      ) : null}
    </AlertDialog>
  )

  const eventDeleteDialog = (
    <AlertDialog
      open={eventToDelete !== null}
      status="danger"
      title="למחוק את האירוע?"
      busy={deleting}
      onClose={() => !deleting && setEventToDelete(null)}
      footer={
        <>
          <Button
            variant="destructive"
            loading={deleting}
            loadingLabel="מוחק…"
            onClick={() => void confirmDeleteShiftEvent()}
          >
            מחיקה
          </Button>
          <Button variant="secondary" disabled={deleting} onClick={() => setEventToDelete(null)}>
            ביטול
          </Button>
        </>
      }
    >
      <p className="t-body">האירוע עוד ריק, ולכן אפשר למחוק אותו.</p>
      {eventDeleteError ? (
        <p className="t-body" role="alert">
          {eventDeleteError}
        </p>
      ) : null}
    </AlertDialog>
  )

  if (isLive) {
    return (
      <div>
        {backButton}
        <LiveShiftScreen
          shift={shift}
          phase={phase}
          bornEvents={bornEvents}
          canManage={manages}
          canCreateEvent={canCreateEvent}
          showEdit={canEdit && !manages}
          actionsMenu={actionsMenu}
          reopenedUntil={reopenedUntil}
          freezeViewer={freezeViewer}
          onEdit={onEdit}
          onNewEvent={() => setNewEventOpen(true)}
          onOpenEvent={onOpenEvent}
          onAskDelete={askDeleteShiftEvent}
          onAskCancel={askCancelShiftEvent}
        />
        <NewShiftEventSheet
          open={newEventOpen}
          shiftId={shiftId}
          onClose={() => setNewEventOpen(false)}
          onCreated={(eventId) => {
            setNewEventOpen(false)
            onOpenEvent?.(eventId)
          }}
        />
        {eventDeleteDialog}
        {eventCancelDialog}
      </div>
    )
  }

  return (
    <div>
      {backButton}

      <div className="detail__title-row">
        <div>
          <h1 className="t-title">
            {plate ? (
              <>
                {kindLabel} · {vehicleLabel} · <span className={monoClass(plate)}>{plate}</span>
              </>
            ) : (
              title
            )}
          </h1>
          <p className="t-caption text-muted">
            <span className="mono">{formatDate(shift.shift_date)}</span>
            {' · '}
            {shift.responders.length} מתנדבים
            {' · '}
            {bornEvents.length} אירועים
            {savedLabel ? ` · ${savedLabel}` : ''}
          </p>
        </div>
        {/* The one rotated stamp in the system belongs on a record's own header. */}
        <span className="detail__title-end">
          <StampChip {...shiftStamp(shiftRecordLogStatus(shift), shiftWindowPhase(shift, new Date()))} header />
          {actionsMenu}
        </span>
      </div>

      {(canEdit && !manages) || editLockedMessage ? (
        <div className="detail__actions">
          {canEdit && !manages ? (
            <Button variant="secondary" onClick={onEdit}>
              עריכה
            </Button>
          ) : null}
          {editLockedMessage ? <p className="t-caption text-muted">{editLockedMessage}</p> : null}
        </div>
      ) : null}

      <ShiftReopenNotice reopenedUntil={reopenedUntil} />

      {newEventAsButton ? (
        <Button block onClick={() => setNewEventOpen(true)}>
          אירוע חדש
        </Button>
      ) : null}

      <div className="detail__grid">
        <section className="card detail__aside stack-4">
          <h2 className="t-section">פרטי המשמרת</h2>
          <Ledger>
            <LedgerRow
              label="אחמ״ש"
              value={
                shift.shift_lead
                  ? `${shift.shift_lead.full_name} · ${shift.shift_lead.callsign}`
                  : undefined
              }
            />
            <LedgerRow label="תאריך" value={formatDate(shift.shift_date)} numeric />
            <LedgerRow label="שם משמרת" value={kindLabel} />
            <LedgerRow label="סוג רכב" value={vehicleLabel} />
            {shift.vehicle_type === 'personal' ? (
              <LedgerRow label="לוחית" value={plate ?? undefined} numeric isolate />
            ) : null}
            <LedgerRow
              label='מד אוץ התחלה'
              value={
                odometerKm.start != null ? formatNumber(odometerKm.start) : undefined
              }
              numeric
            />
            <LedgerRow
              label='מד אוץ סיום'
              value={odometerKm.end != null ? formatNumber(odometerKm.end) : undefined}
              numeric
            />
            <LedgerRow
              label="קילומטרים"
              value={
                shift.total_km != null ? (
                  <>
                    <span className="mono">{formatNumber(shift.total_km)}</span> ק״מ
                  </>
                ) : undefined
              }
            />
          </Ledger>
          {shift.notes ? (
            <div className="detail__notes">
              <p className="t-label text-secondary">הערות כלליות</p>
              <p className="t-body">{shift.notes}</p>
            </div>
          ) : null}
        </section>

        <section className="stack-4">
          <div className="card stack-3">
            <h2 className="t-section">מתנדבים ({shift.responders.length})</h2>
            {shift.responders.length === 0 ? (
              <p className="t-body text-secondary">לא שובצו מתנדבים למשמרת זו.</p>
            ) : (
              <ul className="stack-3">
                {shift.responders.map((responder) => {
                  const name = responder.profile?.full_name ?? 'מתנדב'
                  const callsign = responder.profile?.callsign ?? '—'
                  return (
                    <li key={responder.id} className="responder-card__head">
                      <Avatar name={name} size="sm" />
                      <span className="responder-card__identity">
                        <span className="t-body-strong">{name}</span>
                        <span className="t-caption text-muted" style={{ display: 'block' }}>
                          או״ק <span className={monoClass(callsign)}>{callsign}</span>
                        </span>
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div className="card stack-3">
            <h2 className="t-section">אירועים ממשמרת ({bornEvents.length})</h2>
            {bornEvents.length === 0 ? (
              <p className="t-body text-secondary">אין אירועים ממשמרת זו.</p>
            ) : (
              <ul className="stack-3">
                {bornEvents.map((event) => {
                  const snapshot = bornSnapshot(event)
                  const stamp = shiftEventListStamp(snapshot, event.is_cancelled)
                  const savedBy = lastSavedByLabel(event.last_saved?.full_name)
                  const cancelControl = shiftEventCancelControl(event, eventWindowOpen)
                  const mayDelete =
                    isShiftBornEventEmpty(snapshot) &&
                    canDeleteShiftEvent({
                      canManage: manages,
                      canCreateEvent,
                      empty: true,
                      done: event.status === 'done',
                    })
                  return (
                    <li key={event.id}>
                      <div className="event-card event-card--split">
                        <span className="event-card__top">
                          <button
                            type="button"
                            className="event-card__open"
                            onClick={() => onOpenEvent?.(event.id)}
                          >
                            <span className="event-card__type">
                              <EventFrozenMark event={event} viewer={freezeViewer} />
                              <span className="t-body-strong">
                                {event.event_type?.name ?? 'אירוע'}
                              </span>
                            </span>
                          </button>
                          {cancelControl === 'enabled' ? (
                            <Button
                              variant="ghost"
                              className="event-card__cancel"
                              onClick={() => askCancelShiftEvent(event.id)}
                            >
                              סימון כבוטל
                            </Button>
                          ) : null}
                          {cancelControl === 'blocked_treated' ? (
                            <BlockedCancelButton eventId={event.id} />
                          ) : null}
                          <StampChip {...stamp} />
                        </span>
                        <button
                          type="button"
                          className="event-card__open t-caption text-muted"
                          onClick={() => onOpenEvent?.(event.id)}
                        >
                          {policeEventLabel(event.police_event_id)}
                          {savedBy ? ` · ${savedBy}` : ''}
                        </button>
                      </div>
                      {mayDelete ? (
                        <Button variant="ghost" onClick={() => askDeleteShiftEvent(event.id)}>
                          מחיקה
                        </Button>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div className="card stack-3">
            <h2 className="t-section">סיכום אירועים</h2>
            <Ledger>
              <LedgerRow
                label="מספר אירועים לפי סוג"
                value={
                  eventTypeCounts.length > 0
                    ? eventTypeCounts
                        .map((row) => `${row.event_type?.name ?? 'סוג'} × ${row.count}`)
                        .join(', ')
                    : '—'
                }
              />
            </Ledger>
          </div>
        </section>
      </div>

      <NewShiftEventSheet
        open={newEventOpen}
        shiftId={shiftId}
        onClose={() => setNewEventOpen(false)}
        onCreated={(eventId) => {
          setNewEventOpen(false)
          onOpenEvent?.(eventId)
        }}
      />

      {eventDeleteDialog}
      {eventCancelDialog}

      <AlertDialog
        open={confirmDelete}
        status="danger"
        title="למחוק את המשמרת?"
        busy={deleting}
        onClose={() => !deleting && setConfirmDelete(false)}
        footer={
          <>
            <Button
              variant="destructive"
              loading={deleting}
              loadingLabel="מוחק…"
              onClick={() => void confirmDeleteShift()}
            >
              מחיקה
            </Button>
            <Button variant="secondary" disabled={deleting} onClick={() => setConfirmDelete(false)}>
              ביטול
            </Button>
          </>
        }
      >
        <p className="t-body">הפעולה תמחק את המשמרת ואת הנתונים המשויכים אליה. לא ניתן לשחזר.</p>
      </AlertDialog>
    </div>
  )
}
