import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, MapPinned, Plus, Radar, Trash2, User, X } from 'lucide-react'
import { useAuth } from '../lib/auth'
import {
  cockpitDeleteBlock,
  cockpitEventMapPins,
  geocodeCockpitEventPins,
  mergeCockpitEventPins,
  cockpitPinsMissingStoredCoords,
  saveEventGeocodePin,
  cockpitNeighborId,
  cockpitReelDetail,
  cockpitReelLead,
  cockpitReelTitle,
  cockpitShortcut,
  cockpitWindowCountLabel,
  fetchCockpitReel,
  formatCockpitAge,
  formatCockpitClock,
  insertCockpitDraft,
  isCockpitTypingTarget,
  cockpitReelAfterLeavingRow,
  cockpitSelectionAfterForeignEditCancel,
  saveEventLocationPin,
  shouldReuseCockpitCreate,
  type CockpitEventPin,
  type CockpitReelItem,
} from '../lib/cockpit'
import {
  readCockpitMineOnly,
  selectionWithinVisible,
  visibleCockpitReel,
  writeCockpitMineOnly,
} from '../lib/cockpitMineFilter'
import { hasSeenCockpitIntro, markCockpitIntroSeen } from '../lib/cockpitIntro'
import {
  deleteEvent,
  eventDeleteConfirmBody,
  eventDeleteConfirmTitle,
} from '../lib/events'
import {
  discardAbandonedEmptyEventIfAny,
  mountedEventIsAbandonedEmpty,
  todayJerusalem,
} from '../lib/eventForm'
import { monoClass } from '../lib/format'
import { cancelledEventStamp, eventStamp } from '../lib/status'
import { Button, IconButton } from '../components/ui/Button'
import { NewEventButtonShell } from '../components/ui/NewEventButtonShell'
import { AlertDialog } from '../components/ui/AlertDialog'
import { Dialog } from '../components/ui/Dialog'
import { EmptyState } from '../components/ui/EmptyState'
import { EventListSkeleton } from '../components/ui/Skeleton'
import { StampChip } from '../components/ui/StampChip'
import { useToast } from '../components/ui/Toast'
import { OpsMapPanel } from '../components/map/OpsMapPanel'
import { EventFormPage } from './EventFormPage'
import { EventFrozenMark } from '../components/events/EventFrozenMark'
import { useFreezeViewer } from '../lib/freezeViewer'

type CockpitPageProps = {
  selectedEventId?: string
  onSelectEvent: (eventId: string | undefined) => void
}

export function CockpitPage({ selectedEventId, onSelectEvent }: CockpitPageProps) {
  const { user, profile, roles } = useAuth()
  const userId = user?.id
  const isAdmin = roles.includes('admin') || roles.includes('super_admin')
  const deleteViewer = { userId, isAdmin }
  const freezeViewer = useFreezeViewer()
  const { show } = useToast()
  const [reel, setReel] = useState<CockpitReelItem[]>([])
  const [mineOnly, setMineOnly] = useState(() => readCockpitMineOnly(undefined, userId))
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [creating, setCreating] = useState(false)
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<CockpitReelItem | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [now, setNow] = useState(() => new Date())
  const [mapOpen, setMapOpen] = useState(false)
  const [mapEventFocus, setMapEventFocus] = useState<{
    eventId: string
    requestId: number
  } | null>(null)
  const [introOpen, setIntroOpen] = useState(false)
  const [stageEditing, setStageEditing] = useState(false)
  const [previousEventId, setPreviousEventId] = useState<string | undefined>()
  const visibleReel = useMemo(
    () => visibleCockpitReel(reel, userId, mineOnly),
    [reel, userId, mineOnly],
  )
  const knownEventPins = useMemo(() => cockpitEventMapPins(visibleReel), [visibleReel])
  const [geocodedEventPins, setGeocodedEventPins] = useState<CockpitEventPin[]>([])
  const [pinOverrides, setPinOverrides] = useState<Record<string, { lat: number; lng: number }>>(
    {},
  )
  const [locationPinDrop, setLocationPinDrop] = useState<{
    eventId: string
    lat: number
    lng: number
    nonce: number
  } | null>(null)
  const eventPins = useMemo(() => {
    const visibleIds = new Set(visibleReel.map((row) => row.id))
    const visibleGeocodedPins = geocodedEventPins.filter((pin) => visibleIds.has(pin.eventId))
    const merged = mergeCockpitEventPins(knownEventPins, visibleGeocodedPins)
    return merged.map((pin) => {
      const override = pinOverrides[pin.eventId]
      return override ? { ...pin, lat: override.lat, lng: override.lng } : pin
    })
  }, [knownEventPins, geocodedEventPins, visibleReel, pinOverrides])

  useEffect(() => {
    if (!mapOpen) return
    let active = true
    void geocodeCockpitEventPins(visibleReel).then((pins) => {
      if (!active) return
      setGeocodedEventPins(pins)
      for (const pin of cockpitPinsMissingStoredCoords(visibleReel, pins)) {
        void saveEventGeocodePin(pin)
      }
    })
    return () => {
      active = false
    }
  }, [mapOpen, visibleReel])

  function clearDeletePrompt() {
    setConfirmDeleteTarget(null)
  }

  function requestMapEventFocus(eventId: string) {
    setMapEventFocus((prev) => ({
      eventId,
      requestId: (prev?.requestId ?? 0) + 1,
    }))
  }

  function openMap() {
    setMapOpen(true)
    if (selectedEventId) requestMapEventFocus(selectedEventId)
  }

  function closeMap() {
    setMapOpen(false)
    setMapEventFocus(null)
  }

  async function selectEvent(eventId: string, opts?: { editing?: boolean }) {
    if (eventId !== selectedEventId) {
      setPreviousEventId(selectedEventId)
      const leavingId = selectedEventId
      const discarded = await discardAbandonedEmptyEventIfAny()
      setReel((rows) => cockpitReelAfterLeavingRow(rows, leavingId, discarded))
      setStageEditing(Boolean(opts?.editing))
    } else if (opts?.editing) {
      setStageEditing(true)
    }
    clearDeletePrompt()
    onSelectEvent(eventId)
    if (mapOpen) requestMapEventFocus(eventId)
  }

  function dismissForeignEdit() {
    const next = cockpitSelectionAfterForeignEditCancel({
      previousEventId,
      currentEventId: selectedEventId,
    })
    setStageEditing(next.editing)
    if (next.eventId !== selectedEventId) {
      onSelectEvent(next.eventId)
      if (mapOpen && next.eventId) requestMapEventFocus(next.eventId)
    }
  }

  async function handleEventPinMove(eventId: string, lat: number, lng: number) {
    setPinOverrides((current) => ({ ...current, [eventId]: { lat, lng } }))
    if (selectedEventId === eventId && stageEditing) {
      setLocationPinDrop({ eventId, lat, lng, nonce: Date.now() })
      return
    }
    if (!user) return
    const result = await saveEventLocationPin({ eventId, lat, lng, userId: user.id })
    if (!result.ok) {
      show(result.error, 'alert')
      return
    }
    void reloadReel().catch(() => {})
  }

  async function reloadReel() {
    const rows = await fetchCockpitReel()
    setReel(rows)
    setPinOverrides({})
    return rows
  }

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15_000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    if (!userId) return
    setIntroOpen(!hasSeenCockpitIntro(userId))
  }, [userId])

  useEffect(() => {
    if (!userId) return
    setMineOnly(readCockpitMineOnly(undefined, userId))
  }, [userId])

  function dismissIntro() {
    if (userId) markCockpitIntroSeen(userId)
    setIntroOpen(false)
  }

  useEffect(() => {
    let active = true
    fetchCockpitReel()
      .then((rows) => {
        if (!active) return
        setReel(rows)
        setLoadState('ready')
        const firstVisible = visibleCockpitReel(rows, userId, mineOnly)[0]
        if (!selectedEventId && firstVisible) onSelectEvent(firstVisible.id)
      })
      .catch(() => {
        if (active) setLoadState('error')
      })
    return () => {
      active = false
    }
    // First paint only — selection after that is inbox-driven.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function createNew() {
    if (!user || creating) return
    const current = reel.find((row) => row.id === selectedEventId)
    if (current && shouldReuseCockpitCreate(current, user.id, mountedEventIsAbandonedEmpty())) {
      setStageEditing(true)
      return
    }
    setCreating(true)
    await discardAbandonedEmptyEventIfAny()
    const result = await insertCockpitDraft(user.id)
    setCreating(false)
    if (!result.ok) {
      show(result.error, 'alert')
      return
    }
    const draftRow: CockpitReelItem = {
      id: result.eventId,
      created_at: new Date().toISOString(),
      event_date: todayJerusalem(),
      police_event_id: null,
      status: 'draft',
      is_cancelled: false,
      location: null,
      location_lat: null,
      location_lng: null,
      location_pin_source: null,
      shift_lead_id: user.id,
      event_type: null,
      road: null,
      shift_lead: profile
        ? { full_name: profile.full_name, callsign: profile.callsign }
        : null,
      responders: [],
    }
    setReel((rows) => [draftRow, ...rows.filter((row) => row.id !== draftRow.id)])
    void selectEvent(result.eventId, { editing: true })
    void reloadReel().catch(() => {})
  }

  function requestDelete(event: CockpitReelItem) {
    const block = cockpitDeleteBlock(event, deleteViewer)
    if (block) {
      show('אין הרשאה למחוק אירוע שנוצר על ידי אחמ״ש אחר.', 'alert')
      return
    }
    setConfirmDeleteTarget(event)
  }

  async function confirmDelete() {
    const event = confirmDeleteTarget
    if (!event) return
    setDeletingId(event.id)
    const result = await deleteEvent(event.id)
    setDeletingId(null)
    clearDeletePrompt()
    if (!result.ok) {
      show(result.error, 'alert')
      return
    }
    show('האירוע נמחק', 'done')
    const remaining = reel.filter((row) => row.id !== event.id)
    setReel(remaining)
    if (selectedEventId === event.id) {
      onSelectEvent(visibleCockpitReel(remaining, userId, mineOnly)[0]?.id)
    }
  }

  function toggleMineOnly() {
    const next = !mineOnly
    setMineOnly(next)
    writeCockpitMineOnly(next, undefined, userId)
    if (!next) return
    const target = selectionWithinVisible(
      visibleCockpitReel(reel, userId, true).map((row) => row.id),
      selectedEventId,
    )
    if (target === selectedEventId) return
    if (target) void selectEvent(target)
    else {
      setStageEditing(false)
      onSelectEvent(undefined)
    }
  }

  const createNewRef = useRef(createNew)
  const requestDeleteRef = useRef(requestDelete)
  const dismissIntroRef = useRef(dismissIntro)
  createNewRef.current = createNew
  requestDeleteRef.current = requestDelete
  dismissIntroRef.current = dismissIntro

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (introOpen) {
        if (event.key === 'Escape') {
          event.preventDefault()
          dismissIntroRef.current()
        }
        return
      }
      if (confirmDeleteTarget || document.querySelector('[aria-modal="true"]')) return
      if (mapOpen && event.key === 'Escape' && !isCockpitTypingTarget(event.target)) {
        event.preventDefault()
        closeMap()
        return
      }
      const action = cockpitShortcut(event, isCockpitTypingTarget(event.target))
      if (!action) return
      event.preventDefault()
      if (action.type === 'create') {
        void createNewRef.current()
        return
      }
      if (action.type === 'select') {
        const next = cockpitNeighborId(
          visibleReel.map((row) => row.id),
          selectedEventId,
          action.direction,
        )
        if (next && next !== selectedEventId) {
          void selectEvent(next)
        }
        return
      }
      const current = reel.find((row) => row.id === selectedEventId)
      if (current && deletingId !== current.id) requestDeleteRef.current(current)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [confirmDeleteTarget, deletingId, introOpen, mapOpen, onSelectEvent, reel, selectedEventId, visibleReel])

  return (
    <div className="cockpit">
      <aside className="cockpit__reel" aria-label="יומן משמרת">
        <div className="cockpit__reel-head">
          <div className="cockpit__reel-meta">
            <p className="t-num-lg cockpit__clock" aria-label="שעון ירושלים">
              {formatCockpitClock(now.toISOString())}
            </p>
            {loadState === 'ready' ? (
              <p className="t-caption text-muted">{cockpitWindowCountLabel(visibleReel.length)}</p>
            ) : null}
          </div>
          <NewEventButtonShell block>
            <Button
              block
              icon={<Plus size={20} strokeWidth={1.75} aria-hidden="true" />}
              loading={creating}
              loadingLabel="יוצר…"
              onClick={() => void createNew()}
            >
              אירוע חדש
            </Button>
          </NewEventButtonShell>
          <button
            type="button"
            className="fpill fpill--single fpill--toggle cockpit__mine-toggle"
            aria-pressed={mineOnly}
            onClick={toggleMineOnly}
          >
            {mineOnly ? (
              <Check size={16} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <User size={16} strokeWidth={1.75} aria-hidden="true" />
            )}
            <span className="fpill__value">הראה רק אירועים שלי</span>
          </button>
        </div>
        {loadState === 'loading' ? (
          <div className="cockpit__reel-body">
            <EventListSkeleton count={3} />
          </div>
        ) : loadState === 'error' ? (
          <div className="cockpit__reel-body">
            <EmptyState
              icon={<Radar size={40} strokeWidth={1.75} aria-hidden="true" />}
              title="לא ניתן לטעון את הגלגלת"
              caption="בדקו את החיבור ונסו שוב."
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setLoadState('loading')
                    void reloadReel()
                      .then(() => setLoadState('ready'))
                      .catch(() => setLoadState('error'))
                  }}
                >
                  נסיון נוסף
                </Button>
              }
            />
          </div>
        ) : reel.length === 0 ? (
          <div className="cockpit__reel-body">
            <p className="t-caption text-muted cockpit__reel-empty">
              אין אירועים מחמש השעות האחרונות.
            </p>
          </div>
        ) : visibleReel.length === 0 ? (
          <div className="cockpit__reel-body">
            <p className="t-caption text-muted cockpit__reel-empty">
              אין אירועים שלך מחמש השעות האחרונות.
            </p>
          </div>
        ) : (
          <ul className="cockpit__list">
            {visibleReel.map((event) => {
              const current = event.id === selectedEventId
              const stamp = cancelledEventStamp(eventStamp(event.status), event.is_cancelled)
              const policeId = event.police_event_id?.trim()
              const detail = cockpitReelDetail(event)
              const lead = cockpitReelLead(event)
              return (
                <li
                  key={event.id}
                  className={['cockpit__row', current ? 'is-current' : ''].join(' ')}
                >
                  <button
                    type="button"
                    className="cockpit__item"
                    aria-current={current ? 'true' : undefined}
                    onClick={() => void selectEvent(event.id)}
                  >
                    <span
                      className={
                        policeId
                          ? 't-num-lg cockpit__item-id'
                          : 't-body-strong cockpit__item-title is-draft'
                      }
                    >
                      <span className="event-card__type">
                        <EventFrozenMark event={event} viewer={freezeViewer} theme="command" />
                        {cockpitReelTitle(event)}
                      </span>
                    </span>
                    {detail ? (
                      <span className="t-body text-secondary cockpit__item-detail">{detail}</span>
                    ) : null}
                    <span className="cockpit__item-stamp">
                      <StampChip {...stamp} />
                      {lead ? (
                        <span className="t-caption text-secondary">
                          {lead.full_name}
                          {lead.callsign ? (
                            <>
                              {' · '}
                              <span className={monoClass(lead.callsign)}>{lead.callsign}</span>
                            </>
                          ) : null}
                        </span>
                      ) : null}
                    </span>
                    <span className="cockpit__item-age">
                      <span className="t-caption text-muted">
                        {formatCockpitAge(event.created_at, now)}
                      </span>
                    </span>
                  </button>
                  {cockpitDeleteBlock(event, deleteViewer) === 'other_lead' ? null : (
                  <IconButton
                    className="cockpit__delete"
                    variant="ghost"
                    label="מחיקת אירוע"
                    disabled={deletingId === event.id}
                    onClick={() => requestDelete(event)}
                  >
                    <Trash2 size={20} strokeWidth={1.75} aria-hidden="true" />
                  </IconButton>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </aside>
      <section className="cockpit__stage" aria-label="טופס אירוע">
        {selectedEventId ? (
          <EventFormPage
            key={selectedEventId}
            variant="cockpit"
            eventId={selectedEventId}
            cockpitEditing={stageEditing}
            onRequestCockpitEdit={() => setStageEditing(true)}
            onDismissForeignEdit={dismissForeignEdit}
            onCancel={() => {
              setStageEditing(false)
            }}
            onSaved={() => undefined}
            onPersisted={() => {
              void reloadReel().catch(() => {})
            }}
            locationPinDrop={locationPinDrop}
          />
        ) : loadState === 'ready' && reel.length === 0 ? (
          <EmptyState
            icon={
              <picture>
                <source
                  srcSet="/cockpit-quiet-koala.webp"
                  type="image/webp"
                  media="(prefers-reduced-motion: no-preference)"
                />
                <img
                  className="empty__media"
                  src="/cockpit-quiet-koala.png"
                  alt=""
                  width={320}
                  height={320}
                />
              </picture>
            }
            title="אני רואה שהמשמרת שקטה ;)"
            action={
              <NewEventButtonShell>
                <Button
                  className="btn--compact-icon"
                  icon={<Plus size={20} strokeWidth={1.75} aria-hidden="true" />}
                  loading={creating}
                  loadingLabel="יוצר…"
                  onClick={() => void createNew()}
                >
                  אירוע חדש
                </Button>
              </NewEventButtonShell>
            }
          />
        ) : (
          <EmptyState
            icon={<Radar size={40} strokeWidth={1.75} aria-hidden="true" />}
            title="אין אירוע נבחר"
            caption="לחצו על אירוע חדש או בחרו שורה בגלגלת."
            action={
              <NewEventButtonShell>
                <Button
                  icon={<Plus size={20} strokeWidth={1.75} aria-hidden="true" />}
                  loading={creating}
                  loadingLabel="יוצר…"
                  onClick={() => void createNew()}
                >
                  אירוע חדש
                </Button>
              </NewEventButtonShell>
            }
          />
        )}
      </section>
      {mapOpen ? null : (
        <button
          type="button"
          className="cockpit-map-tab"
          aria-expanded={false}
          aria-controls="cockpit-map-drawer"
          onClick={openMap}
        >
          <MapPinned size={20} strokeWidth={1.75} aria-hidden="true" />
          מפה
        </button>
      )}
      {mapOpen ? (
        <div
          id="cockpit-map-drawer"
          className="cockpit-map-drawer"
          role="dialog"
          aria-modal="false"
          aria-labelledby="cockpit-map-title"
        >
          <header className="cockpit-map-drawer__head">
            <h2 id="cockpit-map-title" className="t-section">
              מפה
            </h2>
            <IconButton label="סגירת המפה" onClick={closeMap}>
              <X size={20} strokeWidth={1.75} aria-hidden="true" />
            </IconButton>
          </header>
          <OpsMapPanel
            fill
            requirePins={false}
            eventPins={eventPins}
            focusEventId={mapEventFocus?.eventId}
            focusEventRequestId={mapEventFocus?.requestId}
            onEventSelect={selectEvent}
            onEventPinMove={(eventId, lat, lng) => {
              void handleEventPinMove(eventId, lat, lng)
            }}
          />
        </div>
      ) : null}
      <AlertDialog
        open={Boolean(confirmDeleteTarget)}
        status="danger"
        title={eventDeleteConfirmTitle(confirmDeleteTarget?.police_event_id)}
        busy={Boolean(deletingId)}
        onClose={() => !deletingId && setConfirmDeleteTarget(null)}
        footer={
          <>
            <Button
              variant="destructive"
              loading={Boolean(deletingId)}
              loadingLabel="מוחק…"
              onClick={() => void confirmDelete()}
            >
              מחיקה
            </Button>
            <Button
              variant="secondary"
              disabled={Boolean(deletingId)}
              onClick={() => setConfirmDeleteTarget(null)}
            >
              ביטול
            </Button>
          </>
        }
      >
        <p className="t-body">
          {eventDeleteConfirmBody(confirmDeleteTarget?.responders.length ?? 0)}
        </p>
      </AlertDialog>
      <Dialog
        open={introOpen}
        title="מאחמ״שים? במשמרת האזנה?"
        onClose={dismissIntro}
        footer={
          <Button autoFocus onClick={dismissIntro}>
            הבנתי
          </Button>
        }
      >
        <div className="cockpit-intro">
          <p className="t-body cockpit-intro__lead">
            סידרנו לכם את סביבת האחמ״ש הכי נוחה שיש!
          </p>
          <ol className="cockpit-intro__steps">
            <li className="cockpit-intro__step">
              <span className="cockpit-intro__icon" aria-hidden="true">
                <Plus size={20} strokeWidth={1.75} />
              </span>
              <p className="t-body">מוסיפים אירועים חדשים בגלגלת בצד ימין</p>
            </li>
            <li className="cockpit-intro__step">
              <span className="cockpit-intro__icon" aria-hidden="true">
                <Radar size={20} strokeWidth={1.75} />
              </span>
              <p className="t-body">מנהלים בקלות את כל האירועים הפתוחים</p>
            </li>
            <li className="cockpit-intro__step">
              <span className="cockpit-intro__icon" aria-hidden="true">
                <MapPinned size={20} strokeWidth={1.75} />
              </span>
              <p className="t-body">
                נעזרים במפה בשמאל כדי למצוא מתנדבים קרובים לאירוע
              </p>
            </li>
          </ol>
        </div>
      </Dialog>
    </div>
  )
}
