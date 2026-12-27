import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronRight, FileWarning } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { jerusalemToday } from '../lib/shifts'
import { isShiftEventWindowOpen, shiftWindowPhase, type ShiftPhase } from '../lib/shiftWindow'
import { canManageShifts } from '../lib/shiftEditAccess'
import { managerMayWriteShiftMedia } from '../lib/managerShiftAccess'
import { canChangeShiftEventType, canDeleteFilledShiftEvent } from '../lib/shiftManagerAccess'
import { deleteEvent, eventDeleteConfirmBody, eventDeleteConfirmTitle } from '../lib/events'
import { crewEditExpired, SHIFT_CREW_EDIT_EXPIRED_MESSAGE } from '../lib/shiftCrewEditLimit'
import { fetchShiftReopenedUntil, reopenWindowOpen } from '../lib/shiftReopen'
import {
  fetchShiftBornFillContext,
  resolveShiftBornStash,
  saveShiftBornEventFill,
  saveShiftBornEventType,
  type ShiftBornFillContext,
  shiftBornCompleteErrors,
  type ShiftBornFillDraft,
  type ShiftBornFillErrors,
  type ShiftBornStash,
} from '../lib/shiftBornFill'
import {
  lastSavedByLabel,
  SHIFT_BORN_CHIP,
  SHIFT_BORN_CANCELLED_LOCKED,
  canReopenShiftBornEvent,
  shiftBornMediaWritable,
  shiftBornBeforeShiftDate,
  shiftBornFillAccess,
} from '../lib/shiftBornEvents'
import { formatDate, plateDigits, policeEventIdForInput, POLICE_EVENT_ID_MAX_LENGTH } from '../lib/format'
import { lookupPlate } from '../lib/plateLookup'
import { DEFAULT_PLATE_TYPE, type PlateType } from '../lib/plateTypes'
import {
  applyTreatedPlateLookup,
  commitTreatedPlate,
  failTreatedPlateLookup,
  removeTreatedPlate,
  setTreatedPlateLeftWhere,
  type TreatedPlate,
} from '../lib/treatedPlates'
import { TreatedPlatesField } from '../components/events/TreatedPlatesField'
import { EventMediaGallery } from '../components/events/EventMediaGallery'
import {
  leftoverEventMediaError,
  linkPendingMedia,
  type PendingMediaLink,
} from '../lib/eventMedia'
import { JointEventConfirmDialog } from '../components/events/JointEventConfirmDialog'
import { JointEventLedgerRow } from '../components/events/JointEventLedgerRow'
import {
  fetchSameDayPoliceEventIdRows,
  fetchShiftLeadUsers,
  toJointEventRow,
  type AssignableUser,
} from '../lib/eventForm'
import { formatLeadPerson, mapSecondaryLeadRows } from '../lib/eventShiftLeads'
import {
  changeShiftBornLead,
  followServerLeadWhenUntouched,
  shiftBornLeadPickerOptions,
  shiftLeadIdToSave,
} from '../lib/shiftBornFillLead'
import { JOINT_LOOKUP_FAILED_ERROR, jointConfirmKey, jointSaveDecision } from '../lib/jointEvents'
import { canExportEventReport } from '../lib/eventReport/eventReportModel'
import { EventReportButton } from '../components/events/EventReportButton'
import { EventSaveRulesDialog } from '../components/events/EventSaveRulesDialog'
import {
  skippedPhotoDigits,
  vehiclePhotosIssue,
  type SaveRuleIssue,
} from '../lib/eventSaveRules'
import { fetchEventPhotoCoverage, withPendingPhotoLinks } from '../lib/eventVehiclePhotos'
import { ON_SITE_PATROL_LABEL, ON_SITE_PATROL_MAX_LENGTH, onSitePatrolForInput } from '../lib/onSitePatrol'
import { treatmentDetailCounter } from '../lib/treatmentDetail'
import { AlertDialog } from '../components/ui/AlertDialog'
import { Button } from '../components/ui/Button'
import { CounterStepper } from '../components/ui/CounterStepper'
import { EmptyState } from '../components/ui/EmptyState'
import { FormStickyFooter } from '../components/ui/FormStickyFooter'
import { Ledger, LedgerRow } from '../components/ui/Ledger'
import { StampChip } from '../components/ui/StampChip'
import { SelectField } from '../components/ui/SelectField'
import { TextAreaField } from '../components/ui/TextAreaField'
import { TextField } from '../components/ui/TextField'
import { EventListSkeleton } from '../components/ui/Skeleton'
import { useToast } from '../components/ui/Toast'
import { useDesktopFormSubmit } from '../lib/useDesktopFormSubmit'
import { useRevealFirstError } from '../lib/revealFirstError'
import {
  clearFillDraft,
  decideFillBack,
  fillDraftSavedLabel,
  readFillDraft,
  stashFillDraft,
} from '../lib/fillDraftStash'
import { shouldKeepLiveFormBoot } from '../lib/formDraftSurvival'

const SHIFT_BORN_STASH_SCOPE = 'shiftBorn'

function eventShiftPhase(
  shift: { starts_at?: string | null; ends_at?: string | null } | null,
): ShiftPhase {
  return shiftWindowPhase(
    { starts_at: shift?.starts_at ?? null, ends_at: shift?.ends_at ?? null },
    new Date(),
  )
}
function eventWindowOpenNow(
  shift: { starts_at?: string | null; ends_at?: string | null } | null,
  reopenedUntil: string | null,
): boolean {
  return isShiftEventWindowOpen(
    {
      starts_at: shift?.starts_at ?? null,
      ends_at: shift?.ends_at ?? null,
      crew_reopened_until: reopenedUntil,
    },
    new Date(),
  )
}
function eventCrewEditExpired(
  shift: { shift_date: string; ends_at?: string | null } | null,
  reopenedUntil: string | null,
): boolean {
  if (!shift) return false
  return crewEditExpired(
    { shift_date: shift.shift_date, ends_at: shift.ends_at ?? null, crew_reopened_until: reopenedUntil },
    new Date(),
  )
}
const SHIFT_BORN_STASH_DEBOUNCE_MS = 600

type ShiftBornFillPageProps = {
  eventId: string
  onBack: () => void
  onCompleted?: () => void
}

export function ShiftBornFillPage({ eventId, onBack, onCompleted }: ShiftBornFillPageProps) {
  const { user, roles } = useAuth()
  const { show } = useToast()
  const canManage = canManageShifts(roles)
  const canPickEventType = canChangeShiftEventType(roles)
  const canDeleteEvent = canDeleteFilledShiftEvent(roles)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [ctx, setCtx] = useState<ShiftBornFillContext | null>(null)
  const [reopenedUntil, setReopenedUntil] = useState<string | null>(null)
  const [draft, setDraft] = useState<ShiftBornFillDraft | null>(null)
  const [expectedAt, setExpectedAt] = useState<string | null>(null)
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'denied' | 'error'>('loading')
  const [saving, setSaving] = useState(false)
  const [completing, setCompleting] = useState(false)
  const [eventTypeId, setEventTypeId] = useState('')
  const [savingType, setSavingType] = useState(false)
  const [platePending, setPlatePending] = useState('')
  const [platePendingType, setPlatePendingType] = useState<PlateType>(DEFAULT_PLATE_TYPE)
  const [plateError, setPlateError] = useState<string | undefined>()
  const [unfinishedMediaDrafts, setUnfinishedMediaDrafts] = useState(0)
  const [dropUnfinishedTick, setDropUnfinishedTick] = useState(0)
  /** Photos linked to a vehicle the report has not saved yet. */
  const pendingMediaLinks = useRef<PendingMediaLink[]>([])
  const unlinkedOwnPhotos = useRef(0)
  const onUnlinkedOwnCountChange = useCallback((count: number) => {
    unlinkedOwnPhotos.current = count
  }, [])
  const [vehiclesSavedTick, setVehiclesSavedTick] = useState(0)
  const onPendingLinksChange = useCallback((links: PendingMediaLink[]) => {
    pendingMediaLinks.current = links
  }, [])
  const [mediaError, setMediaError] = useState<string | undefined>()
  const [photoPrompt, setPhotoPrompt] = useState<{
    issues: SaveRuleIssue[]
    complete: boolean
  } | null>(null)
  /** Vehicles the user chose to save without a photo; a vehicle added later is still asked about. */
  const photoSkippedRef = useRef<Set<string>>(new Set())
  /** Which action the joint-event confirm is holding back. */
  const [jointPrompt, setJointPrompt] = useState<'save' | 'complete' | 'reopen' | null>(null)
  /** The date and number the person already confirmed as a joint event. */
  const jointConfirmedKey = useRef<string | null>(null)
  /** Someone else saved this event while it was open here; the local text is kept. */
  const [conflict, setConflict] = useState(false)
  const [errors, setErrors] = useState<ShiftBornFillErrors>({})
  /** Bumped on every failed submit so an identical second failure still re-focuses. */
  const [submitAttempt, setSubmitAttempt] = useState(0)
  const plateLookupTail = useRef(Promise.resolve())
  const draftRef = useRef<ShiftBornFillDraft | null>(null)
  /** The server copy as of the last load or save, and the version it carries. */
  const savedDraftRef = useRef<ShiftBornFillDraft | null>(null)
  const expectedAtRef = useRef<string | null>(null)
  /** The main אחמ״ש the server holds, written into the device copy next to the edits. */
  const serverLeadIdRef = useRef<string | undefined>(undefined)
  const stashLatest = useRef<(() => void) | null>(null)
  const stashTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [localSavedAt, setLocalSavedAt] = useState<number | null>(null)
  const [restoredFromDevice, setRestoredFromDevice] = useState(false)
  /** People the אחמ״ש picker offers. Null until loaded, or when the list is not available. */
  const [leadUsers, setLeadUsers] = useState<AssignableUser[] | null>(null)

  useEffect(() => {
    draftRef.current = draft
  }, [draft])
  useEffect(() => {
    expectedAtRef.current = expectedAt
  }, [expectedAt])

  useEffect(() => {
    serverLeadIdRef.current = ctx?.event.shift_lead_id
  }, [ctx])

  useEffect(() => {
    let active = true

    if (
      shouldKeepLiveFormBoot({
        loadState,
        hasTypedDraft: Boolean(draftRef.current && ctx?.event.id === eventId),
      })
    ) {
      return
    }

    setLoadState('loading')
    setPlatePending('')
    setPlatePendingType(DEFAULT_PLATE_TYPE)
    setPlateError(undefined)
    fetchShiftBornFillContext(eventId)
      .then(async (next) => {
        if (!active) return
        if (!next) {
          setLoadState('denied')
          return
        }
        const reopened = await fetchShiftReopenedUntil(next.event.shift_id)
        if (!active) return
        setReopenedUntil(reopened)
        setCtx(next)
        setEventTypeId(next.event.event_type_id ?? '')
        savedDraftRef.current = next.draft
        const stashed = readFillDraft<ShiftBornStash>(
          SHIFT_BORN_STASH_SCOPE,
          eventId,
          Date.now(),
        )
        // A report this user can no longer edit shows the server's text, never an
        // old device copy (e.g. a teammate completed it after these edits).
        const nextReadOnly = shiftBornFillAccess({
          canManage,
          onCrew: Boolean(user && next.event.responders.some((row) => row.responder_id === user.id)),
          beforeShiftDate: shiftBornBeforeShiftDate(next.event, jerusalemToday()),
          done: next.event.status === 'done',
          phase: eventShiftPhase(next.event.shift),
          crewEditExpired: eventCrewEditExpired(next.event.shift, reopened),
          eventWindowOpen: eventWindowOpenNow(next.event.shift, reopened),
          reopenWindowOpen: reopenWindowOpen(reopened, new Date()),
        }).readOnly
        const resolved = resolveShiftBornStash(next, nextReadOnly ? null : (stashed?.draft ?? null))
        setDraft(resolved.draft)
        if (resolved.restored && stashed) {
          setLocalSavedAt(stashed.savedAt)
          setRestoredFromDevice(true)
          // Same banner as a save that lost the race: the text is kept, and a
          // deliberate save is what replaces the teammate's version.
          setConflict(resolved.serverMovedOn)
        }
        setExpectedAt(next.expected_updated_at)
        setLoadState('ready')
      })
      .catch(() => {
        if (active) setLoadState('error')
      })
    return () => {
      active = false
    }
    // loadState / ctx intentionally omitted — only boot / switch eventId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId])

  useEffect(() => {
    if (loadState !== 'ready') return
    let active = true
    fetchShiftLeadUsers()
      .then((people) => {
        if (active) setLeadUsers(people)
      })
      .catch(() => {
        if (active) setLeadUsers(null)
      })
    return () => {
      active = false
    }
  }, [loadState])

  const assigned = Boolean(
    user && ctx?.event.responders.some((row) => row.responder_id === user.id),
  )
  const beforeShiftDate = ctx ? shiftBornBeforeShiftDate(ctx.event, jerusalemToday()) : false
  const crewWindowClosed = ctx ? eventCrewEditExpired(ctx.event.shift, reopenedUntil) : false
  const reopenOpen = reopenWindowOpen(reopenedUntil, new Date())
  const { readOnly, note: accessNote } = shiftBornFillAccess({
    canManage,
    onCrew: assigned,
    beforeShiftDate,
    done: ctx?.event.status === 'done',
    phase: ctx ? eventShiftPhase(ctx.event.shift) : undefined,
    crewEditExpired: crewWindowClosed,
    eventWindowOpen: ctx ? eventWindowOpenNow(ctx.event.shift, reopenedUntil) : false,
    reopenWindowOpen: reopenOpen,
  })
  const readOnlyNote =
    accessNote ?? (assigned && !canManage && crewWindowClosed ? SHIFT_CREW_EDIT_EXPIRED_MESSAGE : null)
  const canReopen = Boolean(ctx) && canReopenShiftBornEvent({
    canManage,
    onCrew: assigned,
    phase: ctx ? eventShiftPhase(ctx.event.shift) : 'legacy',
    done: ctx?.event.status === 'done',
    crewEditExpired: crewWindowClosed,
    eventWindowOpen: ctx ? eventWindowOpenNow(ctx.event.shift, reopenedUntil) : false,
    cancelled: Boolean(ctx?.event.is_cancelled),
    reopenWindowOpen: reopenOpen,
  })
  const canWriteMedia = shiftBornMediaWritable({
    managerMayWrite: ctx
      ? managerMayWriteShiftMedia({ origin: 'shift', is_cancelled: ctx.event.is_cancelled }, roles)
      : false,
    assigned,
    cancelled: Boolean(ctx?.event.is_cancelled),
    canManage,
    crewEditExpired: crewWindowClosed,
    hasHours: Boolean(ctx?.event.shift?.starts_at && ctx.event.shift.ends_at),
    eventWindowOpen: ctx ? eventWindowOpenNow(ctx.event.shift, reopenedUntil) : false,
    beforeShiftDate,
  })

  useEffect(() => {
    if (!draft || loadState !== 'ready' || readOnly) return
    const flush = () => {
      const current = draftRef.current
      if (!current) return
      // Nothing typed since the last load or save: a copy would only be restored
      // later over a teammate's newer save.
      if (JSON.stringify(current) === JSON.stringify(savedDraftRef.current)) {
        clearFillDraft(SHIFT_BORN_STASH_SCOPE, eventId)
        return
      }
      const stash: ShiftBornStash = {
        ...current,
        base_updated_at: expectedAtRef.current ?? undefined,
        base_shift_lead_id: serverLeadIdRef.current,
      }
      stashFillDraft(SHIFT_BORN_STASH_SCOPE, eventId, stash, Date.now())
      setLocalSavedAt(Date.now())
    }
    stashLatest.current = flush
    if (stashTimer.current) clearTimeout(stashTimer.current)
    stashTimer.current = setTimeout(flush, SHIFT_BORN_STASH_DEBOUNCE_MS)
    return () => {
      if (stashTimer.current) clearTimeout(stashTimer.current)
    }
  }, [draft, loadState, eventId, readOnly])

  useEffect(() => {
    function flushHidden() {
      if (document.visibilityState === 'hidden') stashLatest.current?.()
    }
    function flushHide() {
      stashLatest.current?.()
    }
    document.addEventListener('visibilitychange', flushHidden)
    window.addEventListener('pagehide', flushHide)
    return () => {
      document.removeEventListener('visibilitychange', flushHidden)
      window.removeEventListener('pagehide', flushHide)
    }
  }, [])

  function persistLocalDraft() {
    stashLatest.current?.()
  }

  async function confirmDeleteEvent() {
    setDeleting(true)
    const result = await deleteEvent(eventId)
    setDeleting(false)
    if (!result.ok) {
      show(result.error, 'alert')
      return
    }
    setConfirmDelete(false)
    show('האירוע נמחק', 'done')
    clearFillDraft(SHIFT_BORN_STASH_SCOPE, eventId)
    onBack()
  }

  function leaveFill() {
    persistLocalDraft()
    onBack()
  }

  function handleFillBack() {
    switch (decideFillBack(false, unfinishedMediaDrafts)) {
      case 'drop_unfinished_photo':
        setDropUnfinishedTick((tick) => tick + 1)
        return
      case 'show_docs':
        persistLocalDraft()
        return
      case 'leave':
        leaveFill()
    }
  }

  async function onEventTypeChange(nextTypeId: string) {
    if (!ctx || savingType) return
    const previousTypeId = ctx.event.event_type_id ?? eventTypeId
    if (nextTypeId === previousTypeId) return
    const expected = expectedAtRef.current
    if (!expected) return
    const shown = eventTypeId
    setEventTypeId(nextTypeId)
    setSavingType(true)
    const result = await saveShiftBornEventType({
      eventId,
      previousTypeId,
      nextTypeId,
      expectedUpdatedAt: expected,
    })
    setSavingType(false)
    if (!result.ok) {
      setEventTypeId(shown)
      show(result.error, 'alert')
      return
    }
    if ('unchanged' in result) return
    setExpectedAt(result.updated_at)
    setCtx((current) => {
      if (!current) return current
      const name =
        current.eventTypes.find((row) => row.id === nextTypeId)?.name ??
        current.event.event_type?.name ??
        null
      return {
        ...current,
        expected_updated_at: result.updated_at,
        event: {
          ...current.event,
          event_type_id: nextTypeId,
          event_type: name ? { name } : current.event.event_type,
          updated_at: result.updated_at,
        },
      }
    })
    show('סוג האירוע נשמר', 'done')
  }

  function patchDraft(patch: Partial<ShiftBornFillDraft>) {
    setDraft((current) => (current ? { ...current, ...patch } : current))
  }

  function treatedValue(kindId: string): number {
    return draft?.treated.find((row) => row.vehicle_kind_id === kindId)?.quantity ?? 0
  }

  function bumpTreated(kindId: string, delta: number) {
    if (!draft) return
    const prev = treatedValue(kindId)
    const quantity = Math.min(99, Math.max(0, prev + delta))
    const others = draft.treated.filter((row) => row.vehicle_kind_id !== kindId)
    patchDraft({
      treated: quantity > 0 ? [...others, { vehicle_kind_id: kindId, quantity }] : others,
    })
  }

  function enqueuePlateLookup({ plate_number: plateNumber, details_status }: TreatedPlate) {
    if (details_status !== 'pending') return
    plateLookupTail.current = plateLookupTail.current.then(async () => {
      const hit = await lookupPlate(plateNumber)
      const key = plateDigits(plateNumber)
      setDraft((current) => {
        if (!current) return current
        return {
          ...current,
          treated_plates: hit
            ? applyTreatedPlateLookup(current.treated_plates, key, hit)
            : failTreatedPlateLookup(current.treated_plates, key),
        }
      })
    })
  }

  function onCommitTreatedPlate() {
    if (!draft || readOnly) return
    const result = commitTreatedPlate(platePendingType, platePending, draft.treated_plates)
    if (!result.ok) {
      setPlateError(result.error)
      return
    }
    patchDraft({ treated_plates: result.plates })
    setPlatePending('')
    setPlatePendingType(DEFAULT_PLATE_TYPE)
    setPlateError(undefined)
    enqueuePlateLookup(result.plate)
  }

  /**
   * Opens the "no photo for these vehicles" prompt when one is due. Counts photos
   * saved on the event and photos linked to a vehicle this form has not saved yet.
   */
  async function photoPromptOpened(complete: boolean): Promise<boolean> {
    if (!draft) return false
    const saved = await fetchEventPhotoCoverage(eventId)
    const covered = saved ? withPendingPhotoLinks(saved, pendingMediaLinks.current) : null
    const issue = vehiclePhotosIssue(
      draft.treated_plates,
      covered,
      photoSkippedRef.current,
      unlinkedOwnPhotos.current,
    )
    if (!issue) return false
    setPhotoPrompt({ issues: [issue], complete })
    return true
  }

  function onRemoveTreatedPlate(plateDigitsKey: string) {
    if (!draft || readOnly) return
    patchDraft({
      treated_plates: removeTreatedPlate(draft.treated_plates, plateDigitsKey),
    })
  }

  function onLeftWhereChange(plateDigitsKey: string, value: string) {
    if (!draft || readOnly) return
    patchDraft({
      treated_plates: setTreatedPlateLeftWhere(draft.treated_plates, plateDigitsKey, value),
    })
  }

  function persistAction(complete: boolean, reopen: boolean): 'save' | 'complete' | 'reopen' {
    if (reopen) return 'reopen'
    return complete ? 'complete' : 'save'
  }

  /** True when the save must wait: the joint confirm opened, or the lookup failed. */
  async function jointCheckStopsSave(action: 'save' | 'complete' | 'reopen'): Promise<boolean> {
    if (!draft || !ctx || !draft.police_event_id.trim()) return false
    if (jointConfirmedKey.current === jointConfirmKey(ctx.event.event_date, draft.police_event_id)) {
      return false
    }
    try {
      const existing = await fetchSameDayPoliceEventIdRows({
        eventDate: ctx.event.event_date,
        policeEventId: draft.police_event_id,
      })
      const decision = jointSaveDecision({
        eventDate: ctx.event.event_date,
        policeEventId: draft.police_event_id,
        origin: 'shift',
        currentEventId: eventId,
        existing: existing.map(toJointEventRow),
      })
      if (decision !== 'confirm') return false
    } catch {
      show(JOINT_LOOKUP_FAILED_ERROR, 'alert')
      return true
    }
    setJointPrompt(action)
    return true
  }

  function proceedJointSave() {
    if (!draft || !ctx || !jointPrompt) return
    jointConfirmedKey.current = jointConfirmKey(ctx.event.event_date, draft.police_event_id)
    const action = jointPrompt
    setJointPrompt(null)
    if (action === 'complete') void onComplete()
    else if (action === 'reopen') void onReopen()
    else void onSave()
  }

  /** After a save that moved the main אחמ״ש, show the new lead as the saved one. */
  function applySavedShiftLead(chosenLeadId: string) {
    setCtx((current) => {
      if (!current) return current
      const { event } = current
      if (shiftLeadIdToSave(chosenLeadId, event.shift_lead_id) === null) return current
      const picked = leadUsers?.find((person) => person.id === chosenLeadId)
      if (!picked) return current
      const next = changeShiftBornLead({
        previousMainId: event.shift_lead_id,
        previousMain: event.shift_lead ?? { full_name: '', callsign: '' },
        nextMainId: chosenLeadId,
        secondaries: mapSecondaryLeadRows(event.secondary_leads),
      })
      return {
        ...current,
        event: {
          ...event,
          shift_lead_id: next.mainId,
          shift_lead: { full_name: picked.full_name, callsign: picked.callsign },
          secondary_leads: next.secondaries,
        },
      }
    })
  }

  async function persist(complete: boolean, reopen = false) {
    if (!draft || !expectedAt) return
    if (await jointCheckStopsSave(persistAction(complete, reopen))) return false
    const result = await saveShiftBornEventFill({
      eventId,
      expectedUpdatedAt: expectedAt,
      draft,
      complete,
      reopen,
      savedShiftLeadId: ctx?.event.shift_lead_id,
    })
    if (!result.ok) {
      show(result.error, 'alert')
      if (result.error.includes('רעננו')) {
        const next = await fetchShiftBornFillContext(eventId)
        if (next) {
          // Never replace what the user typed. Conflict detection exists to prevent
          // loss; adopting the server copy here would guarantee it, and would
          // penalise precisely the person who was still working. Take the new
          // token so a deliberate re-save can win, keep their text, and say so.
          setCtx((current) => (current ? { ...current, ...next, draft: current.draft } : next))
          setEventTypeId(next.event.event_type_id ?? '')
          setDraft((current) =>
            current && ctx
              ? followServerLeadWhenUntouched(
                  current,
                  ctx.event.shift_lead_id,
                  next.event.shift_lead_id,
                )
              : current,
          )
          setExpectedAt(next.expected_updated_at)
          setConflict(true)
        }
      }
      return false
    }
    savedDraftRef.current = draft
    applySavedShiftLead(draft.shift_lead_id)
    setExpectedAt(result.updated_at)
    setConflict(false)
    // The save replaced the vehicle rows: link waiting photos, then re-read every link.
    if (pendingMediaLinks.current.length > 0) {
      await linkPendingMedia(eventId, pendingMediaLinks.current, { eventId })
    }
    setVehiclesSavedTick((n) => n + 1)
    return true
  }

  async function onSave() {
    setSaving(true)
    if (await photoPromptOpened(false)) {
      setSaving(false)
      return
    }
    const ok = await persist(false)
    setSaving(false)
    if (ok) show('הטיוטה נשמרה', 'done')
  }

  async function onReopen() {
    setSaving(true)
    const ok = await persist(false, true)
    setSaving(false)
    if (!ok) return
    setCtx((current) =>
      current ? { ...current, event: { ...current.event, status: 'in_progress' } } : current,
    )
    show('הדיווח נפתח מחדש', 'done')
  }

  async function onComplete() {
    if (!draft) return
    const fieldErrors = shiftBornCompleteErrors(draft, Boolean(ctx?.event.is_cancelled))
    if (Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors)
      show('יש להשלים את השדות המסומנים כדי לסיים את הדיווח.', 'alert')
      setSubmitAttempt((n) => n + 1)
      return
    }
    setErrors({})
    const leftover = leftoverEventMediaError(unfinishedMediaDrafts, 'complete')
    if (leftover) {
      setMediaError(leftover)
      show(leftover, 'alert')
      return
    }
    setCompleting(true)
    if (await photoPromptOpened(true)) {
      setCompleting(false)
      return
    }
    const ok = await persist(true)
    setCompleting(false)
    if (ok) {
      clearFillDraft(SHIFT_BORN_STASH_SCOPE, eventId)
      show('הדיווח הושלם', 'done')
      onCompleted?.()
    }
  }

  useRevealFirstError(submitAttempt)

  useDesktopFormSubmit(() => void onSave(), {
    enabled: loadState === 'ready' && Boolean(draft) && !readOnly && !saving && !completing,
  })

  if (loadState === 'denied' || loadState === 'error') {
    return (
      <EmptyState
        icon={<FileWarning size={40} strokeWidth={1.75} />}
        title={
          loadState === 'error'
            ? 'טעינת האירוע נכשלה. בדקו את החיבור ונסו שוב.'
            : 'אין לך הרשאה לצפות באירוע זה או שהאירוע אינו קיים.'
        }
        action={
          <Button variant="secondary" onClick={onBack}>
            חזרה
          </Button>
        }
      />
    )
  }

  if (loadState === 'loading' || !ctx || !draft) {
    return <EventListSkeleton count={2} />
  }

  const savedLabel = lastSavedByLabel(ctx.event.last_saved?.full_name)
  const savedLead = ctx.event.shift_lead ?? undefined
  const leadOptions = shiftBornLeadPickerOptions(
    leadUsers ?? [],
    ctx.event.shift_lead_id,
    savedLead,
  )
  const leadPickerShown = (leadUsers?.length ?? 0) > 0
  const leadChanged = shiftLeadIdToSave(draft.shift_lead_id, ctx.event.shift_lead_id) !== null

  return (
    <div className="responder-fill">
      <div className="event-form__panel" data-theme="field">
        <div className="event-form__head">
          <button type="button" className="event-form__back" onClick={handleFillBack}>
            <ChevronRight size={20} strokeWidth={1.75} aria-hidden="true" />
            חזרה
          </button>
          <div className="event-form__title-row">
            <div className="event-form__title-block">
              <h1 className="t-title">תיעוד אירוע ממשמרת</h1>
              {savedLabel ? <p className="t-caption text-muted">{savedLabel}</p> : null}
              {restoredFromDevice && !readOnly && localSavedAt ? (
                <p className="t-caption text-muted">
                  {`שוחזר מהמכשיר ${fillDraftSavedLabel(localSavedAt)}`}
                </p>
              ) : null}
            </div>
            <StampChip label={SHIFT_BORN_CHIP} tone="draft" />
          </div>
          {canExportEventReport(roles) ? (
            <div className="detail__actions">
              <EventReportButton
                eventId={eventId}
                hasUnsavedChanges={JSON.stringify(draft) !== JSON.stringify(savedDraftRef.current)}
              />
            </div>
          ) : null}
        </div>

        {ctx.event.is_cancelled ? (
          <p className="banner banner--info t-body" role="status">
            {SHIFT_BORN_CANCELLED_LOCKED}
          </p>
        ) : null}

        {readOnlyNote ? (
          <p className="banner banner--info t-body" role="status">
            {readOnlyNote}
          </p>
        ) : null}

        {conflict ? (
          <p className="banner banner--alert t-body" role="alert">
            מישהו שמר את האירוע בזמן שמילאתם. הפרטים שהזנתם נשמרו כאן ולא נמחקו.
            בדקו אותם ולחצו שוב על שמירה כדי לשמור את הגרסה שלכם.
          </p>
        ) : null}

        <section className="card responder-fill__context stack-4">
          <Ledger>
            <LedgerRow label="תאריך" value={formatDate(ctx.event.event_date)} numeric />
            <JointEventLedgerRow
              eventId={eventId}
              policeEventId={draft?.police_event_id}
              refreshKey={expectedAt}
            />
            {canPickEventType ? null : (
              <LedgerRow label="סוג אירוע" value={ctx.event.event_type?.name ?? undefined} />
            )}
            {leadPickerShown ? null : (
              <LedgerRow label="אחמ״ש" value={formatLeadPerson(savedLead) || undefined} />
            )}
          </Ledger>
          {leadPickerShown ? (
            <SelectField
              label="אחמ״ש"
              searchable
              searchPlaceholder="חיפוש לפי שם או או״ק"
              value={draft.shift_lead_id}
              disabled={readOnly}
              hint={
                leadChanged && savedLead
                  ? `${formatLeadPerson(savedLead)} יתווסף כאחמ״ש משני.`
                  : 'לא חובה. ברירת המחדל היא אחמ״ש המשמרת.'
              }
              options={leadOptions}
              onChange={(event) => patchDraft({ shift_lead_id: event.target.value })}
            />
          ) : null}
          {canPickEventType ? (
            <SelectField
              label="סוג אירוע"
              required
              value={eventTypeId}
              disabled={savingType}
              options={ctx.eventTypes
                .map((row) => ({ value: row.id, label: row.name }))
                .concat(
                  eventTypeId && !ctx.eventTypes.some((row) => row.id === eventTypeId)
                    ? [{ value: eventTypeId, label: ctx.event.event_type?.name ?? 'סוג אירוע' }]
                    : [],
                )}
              onChange={(event) => void onEventTypeChange(event.target.value)}
            />
          ) : null}
        </section>

        <section className="form-section responder-fill__section">
          <h2 className="form-section__heading">פרטי הטיפול</h2>
          <div className="form-section__fields">
            <TextField
              label="מספר אירוע"
              numeric
              isolate
              inputMode="numeric"
              autoComplete="off"
              pattern="[0-9]*"
              maxLength={POLICE_EVENT_ID_MAX_LENGTH}
              value={draft.police_event_id}
              disabled={readOnly}
              onChange={(event) =>
                patchDraft({ police_event_id: policeEventIdForInput(event.target.value) })
              }
            />
            {ctx.event.shift?.starts_at || (draft.on_site_patrol ?? '').trim() ? (
              <TextField
                label={ON_SITE_PATROL_LABEL}
                maxLength={ON_SITE_PATROL_MAX_LENGTH}
                autoComplete="off"
                value={draft.on_site_patrol}
                disabled={readOnly}
                onChange={(event) =>
                  patchDraft({ on_site_patrol: onSitePatrolForInput(event.target.value) })
                }
              />
            ) : null}
            <SelectField
              label="כביש"
              searchable
              required
              error={errors.road_id}
              searchPlaceholder="חיפוש כביש"
              value={draft.road_id}
              disabled={readOnly}
              options={ctx.roads.map((road) => ({ value: road.id, label: road.name }))}
              onChange={(event) => patchDraft({ road_id: event.target.value })}
            />
            <TextField
              label="מיקום"
              required
              error={errors.location}
              placeholder="למשל: מחלף שורק, לכיוון צפון"
              value={draft.location}
              disabled={readOnly}
              onChange={(event) => patchDraft({ location: event.target.value })}
            />
            <TextAreaField
              label="פירוט הטיפול"
              required={!ctx.event.is_cancelled}
              counter={
                ctx.event.is_cancelled
                  ? undefined
                  : treatmentDetailCounter(draft.treatment_detail)
              }
              error={errors.treatment_detail}
              value={draft.treatment_detail}
              disabled={readOnly}
              rows={5}
              onChange={(event) => patchDraft({ treatment_detail: event.target.value })}
            />
            <TreatedPlatesField
              plates={draft.treated_plates}
              pending={platePending}
              pendingType={platePendingType}
              error={plateError}
              disabled={readOnly}
              onPendingChange={(type, value) => {
                setPlatePendingType(type)
                setPlatePending(value)
                setPlateError(undefined)
              }}
              onCommit={onCommitTreatedPlate}
              onRemove={onRemoveTreatedPlate}
              onLeftWhereChange={onLeftWhereChange}
            />
            <EventMediaGallery
              eventId={eventId}
              canWrite={Boolean(canWriteMedia)}
              showEmptyCopy={false}
              viewerId={user?.id ?? null}
              error={mediaError}
              dropUnfinishedTick={dropUnfinishedTick}
              formVehicles={draft.treated_plates}
              plateOwner={{ eventId }}
              onPendingLinksChange={onPendingLinksChange}
              onUnlinkedOwnCountChange={onUnlinkedOwnCountChange}
              vehiclesSavedTick={vehiclesSavedTick}
              onUnfinishedChange={(count) => {
                setUnfinishedMediaDrafts(count)
                if (count === 0) setMediaError(undefined)
              }}
            />
            <div className="assignment-card__treated">
              <p className="t-label text-secondary">רכבים שטופלו</p>
              <div className="assignment-card__steppers">
                {ctx.vehicleKinds.map((kind) => (
                  <CounterStepper
                    key={kind.id}
                    label={kind.name}
                    value={treatedValue(kind.id)}
                    disabled={readOnly}
                    onDelta={(delta) => bumpTreated(kind.id, delta)}
                  />
                ))}
              </div>
            </div>
            <TextAreaField
              label="הערות"
              value={draft.treatment_notes}
              disabled={readOnly}
              onChange={(event) => patchDraft({ treatment_notes: event.target.value })}
            />
          </div>
        </section>

        {canDeleteEvent ? (
          <section className="form-section responder-fill__section">
            <Button variant="destructive" onClick={() => setConfirmDelete(true)}>
              מחיקה
            </Button>
          </section>
        ) : null}

        {readOnly ? null : (
          <FormStickyFooter>
            <div className="event-form__footer-actions event-form__footer-actions--side-by-side">
              <Button loading={completing} loadingLabel="שומר…" onClick={() => void onComplete()}>
                סיום דיווח
              </Button>
              <Button
                variant="secondary"
                loading={saving}
                loadingLabel="שומר…"
                disabled={completing}
                onClick={() => void onSave()}
              >
                שמירת טיוטה
              </Button>
              {canReopen ? (
                <Button
                  variant="secondary"
                  loading={saving}
                  loadingLabel="שומר…"
                  disabled={completing}
                  onClick={() => void onReopen()}
                >
                  פתיחה מחדש
                </Button>
              ) : null}
            </div>
          </FormStickyFooter>
        )}
      </div>
      <AlertDialog
        open={confirmDelete}
        status="danger"
        title={eventDeleteConfirmTitle(draft.police_event_id)}
        busy={deleting}
        onClose={() => !deleting && setConfirmDelete(false)}
        footer={
          <>
            <Button
              variant="destructive"
              loading={deleting}
              loadingLabel="מוחק…"
              onClick={() => void confirmDeleteEvent()}
            >
              מחיקה
            </Button>
            <Button variant="secondary" disabled={deleting} onClick={() => setConfirmDelete(false)}>
              ביטול
            </Button>
          </>
        }
      >
        <p className="t-body">{eventDeleteConfirmBody(ctx.event.responders.length)}</p>
      </AlertDialog>
      <JointEventConfirmDialog
        open={jointPrompt !== null}
        onProceed={proceedJointSave}
        onCancel={() => setJointPrompt(null)}
      />
      <EventSaveRulesDialog
        open={Boolean(photoPrompt)}
        issues={photoPrompt?.issues ?? []}
        onBack={() => setPhotoPrompt(null)}
        onProceed={() => {
          if (!photoPrompt) return
          for (const digits of skippedPhotoDigits(photoPrompt.issues)) {
            photoSkippedRef.current.add(digits)
          }
          setPhotoPrompt(null)
          if (photoPrompt.complete) void onComplete()
          else void onSave()
        }}
      />
    </div>
  )
}
