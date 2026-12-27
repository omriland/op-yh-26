import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, FileWarning } from 'lucide-react'
import { useAuth } from '../lib/auth'
import {
  chosenOdometerUnit,
  completeResponderFill,
  fetchResponderFillContext,
  fetchResponderVehicleChoices,
  fillHeaderStatus,
  mergeFillVehicleChoices,
  NO_LINKED_VEHICLE_FILL_HINT,
  RESPONDER_FILL_CANCELLED_NOTE,
  odometerDelta,
  odometerRangeError,
  restoreResponderFillDraft,
  saveResponderFillDraft,
  type ResponderFillContext,
  type ResponderFillDraft,
  type ResponderFillErrors,
} from '../lib/responderFill'
import { canEditOwnFinalLog, LOG_EDIT_WINDOW_MS } from '../lib/responderLogEditWindow'
import { loadFillByToken, saveFillByToken } from '../lib/responderFillToken'
import { StampWithNote } from '../components/ui/StampWithNote'
import {
  digitsOnly,
  formatDate,
  formatDateTime,
  formatNumber,
  formatPlate,
  plateDigits,
} from '../lib/format'
import { odometerEndValue } from '../components/events/OdometerEndValue'
import {
  MILES_VEHICLE_FILL_HINT,
  milesToKm,
  odometerFieldLabels,
  odometerUnitOf,
  type OdometerUnit,
} from '../lib/odometerUnit'
import { lookupPlate } from '../lib/plateLookup'
import { DEFAULT_PLATE_TYPE } from '../lib/plateTypes'
import {
  applyTreatedPlateLookup,
  commitTreatedPlate,
  failTreatedPlateLookup,
  removeTreatedPlate,
  setTreatedPlateLeftWhere,
  settleTreatedPlatePending,
  type TreatedPlate,
} from '../lib/treatedPlates'
import { TreatedPlatesField } from '../components/events/TreatedPlatesField'
import { TreatedPlateStack } from '../components/events/TreatedPlateStack'
import { EventMediaGallery } from '../components/events/EventMediaGallery'
import { EventSaveRulesDialog } from '../components/events/EventSaveRulesDialog'
import {
  evaluateResponderFillSaveRules,
  mergeFieldErrors,
  skippedPhotoDigits,
  type SaveRuleIssue,
} from '../lib/eventSaveRules'
import { withPendingPhotoLinks } from '../lib/eventVehiclePhotos'
import type { PendingMediaLink } from '../lib/eventMedia'
import { sessionMediaSource, tokenMediaSource } from '../lib/eventMediaSource'
import { treatmentDetailCounter } from '../lib/treatmentDetail'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { FormStickyFooter } from '../components/ui/FormStickyFooter'
import { Ledger, LedgerRow } from '../components/ui/Ledger'
import { SelectField } from '../components/ui/SelectField'
import { TextAreaField } from '../components/ui/TextAreaField'
import { TextField } from '../components/ui/TextField'
import { EventListSkeleton } from '../components/ui/Skeleton'
import { captureEvent } from '../lib/posthog'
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
import { ShiftBornFillPage } from './ShiftBornFillPage'

const FILL_STASH_SCOPE = 'responder'
/** Long enough to not thrash on every keystroke, short enough to survive a kill. */
const FILL_STASH_DEBOUNCE_MS = 600
/** --duration-base is 180ms; hold long enough for the press to read, then leave. */
const STAMP_PRESS_HOLD_MS = 700

/** A typed 0 is a reading, not an empty field. */
function odometerLedgerValue(raw: string): string | undefined {
  const value = odometerReading(raw)
  return value == null ? undefined : formatNumber(value)
}

function odometerReading(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const value = Number(trimmed)
  return Number.isFinite(value) ? value : null
}

type ResponderFillPageProps = {
  eventId: string
  /** Opaque fill link token — when set, load/save via Edge (no Auth session required). */
  fillToken?: string
  onBack: () => void
  onCompleted: () => void
}

export function ResponderFillPage({
  eventId,
  fillToken,
  onBack,
  onCompleted,
}: ResponderFillPageProps) {
  const { user } = useAuth()
  const { show } = useToast()
  const [ctx, setCtx] = useState<ResponderFillContext | null>(null)
  /** The email link's responder: photos uploaded through the link are theirs. */
  const [linkResponderId, setLinkResponderId] = useState<string | null>(null)
  const mediaSource = useMemo(
    () => (fillToken ? tokenMediaSource(fillToken) : sessionMediaSource),
    [fillToken],
  )
  const [draft, setDraft] = useState<ResponderFillDraft | null>(null)
  /** `shift_born`: the crew documents this event once, in the shared report. */
  const [loadState, setLoadState] = useState<
    'loading' | 'ready' | 'denied' | 'error' | 'shift_born'
  >('loading')
  const [errors, setErrors] = useState<ResponderFillErrors>({})
  const [savingDraft, setSavingDraft] = useState(false)
  const [completing, setCompleting] = useState(false)
  const [unfinishedMediaDrafts, setUnfinishedMediaDrafts] = useState(0)
  const [dropUnfinishedTick, setDropUnfinishedTick] = useState(0)
  /** Photos linked to a vehicle the report has not saved yet. */
  const pendingMediaLinks = useRef<PendingMediaLink[]>([])
  const unlinkedOwnPhotos = useRef(0)
  const onUnlinkedOwnCountChange = useCallback((count: number) => {
    unlinkedOwnPhotos.current = count
  }, [])
  const [vehiclesSavedTick, setVehiclesSavedTick] = useState(0)
  const [localSavedAt, setLocalSavedAt] = useState<number | null>(null)
  const [restoredFromDevice, setRestoredFromDevice] = useState(false)
  /** Bumped on every failed submit so an identical second failure still re-focuses. */
  const [submitAttempt, setSubmitAttempt] = useState(0)
  /** Holds the screen just long enough to show the stamp land — 07-motion.md. */
  const [justCompleted, setJustCompleted] = useState(false)
  const [notifyPrompt, setNotifyPrompt] = useState<SaveRuleIssue[] | null>(null)
  /** Vehicles the responder chose to save without a photo; a vehicle added later is still asked about. */
  const photoSkippedRef = useRef<Set<string>>(new Set())
  const pendingSaveMode = useRef<'draft' | 'complete' | null>(null)
  const plateLookupTail = useRef(Promise.resolve())
  const stashTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const stashLatest = useRef<(() => void) | null>(null)
  const draftRef = useRef<ResponderFillDraft | null>(null)
  const ctxRef = useRef<ResponderFillContext | null>(null)

  useEffect(() => {
    draftRef.current = draft
  }, [draft])

  useEffect(() => {
    ctxRef.current = ctx
  }, [ctx])

  const userId = user?.id

  useEffect(() => {
    let active = true

    // Same event already live — don't wipe typing when auth object identity churns.
    if (
      shouldKeepLiveFormBoot({
        loadState,
        hasTypedDraft: Boolean(
          draftRef.current &&
            ctxRef.current &&
            ctxRef.current.eventId === eventId,
        ),
      })
    ) {
      return
    }

    setLoadState('loading')

    if (fillToken) {
      loadFillByToken(fillToken)
        .then((result) => {
          if (!active) return
          if (!result.ok || !result.context) {
            setLoadState('denied')
            return
          }
          setCtx(result.context)
          setLinkResponderId(result.context.responderId ?? null)
          setDraft(restoreDraft(result.context.assignmentId, result.context.draft))
          setLoadState('ready')
        })
        .catch(() => {
          if (active) setLoadState('error')
        })
      return () => {
        active = false
      }
    }

    if (!userId) {
      setLoadState('denied')
      return
    }

    fetchResponderFillContext(eventId, userId)
      .then((next) => {
        if (!active) return
        if (!next) {
          setLoadState('denied')
          return
        }
        // The one guard for every route into a per-responder report (inbox CTA,
        // own card, /fill URL, post-login link): a shift-born event never asks
        // anyone for plate, odometer or route.
        if (next.origin === 'shift') {
          setLoadState('shift_born')
          return
        }
        setCtx(next)
        setDraft(restoreDraft(next.assignmentId, next.draft))
        setLoadState('ready')
      })
      .catch(() => {
        if (active) setLoadState('error')
      })

    return () => {
      active = false
    }
    // loadState intentionally omitted — only boot / switch event / token
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, userId, fillToken])

  const ownLogEditable = ctx
    ? canEditOwnFinalLog({
        participationStatus: ctx.participationStatus,
        finalizedAt: ctx.finalized_at,
        eventStatus: ctx.eventStatus,
        eventCancelled: ctx.is_cancelled,
        now: new Date(),
      })
    : false
  const editingFinished = Boolean(ctx && ctx.participationStatus === 'done' && ownLogEditable)
  const readOnly =
    !ctx ||
    !ownLogEditable ||
    (ctx.eventStatus === 'done' && ctx.participationStatus !== 'done')
  const eventClosedWhileOpen =
    ctx?.eventStatus === 'done' && ctx.participationStatus !== 'done'
  const eventCancelledWhileOpen =
    Boolean(ctx?.is_cancelled) && ctx?.participationStatus !== 'done'

  /**
   * Prefer the device copy when it differs from the server row. It can only differ
   * if it was written after the last successful save, so it is the newer of the two.
   */
  function restoreDraft(
    assignmentId: string,
    serverDraft: ResponderFillDraft,
  ): ResponderFillDraft {
    const stashed = readFillDraft<ResponderFillDraft>(
      FILL_STASH_SCOPE,
      assignmentId,
      Date.now(),
    )
    if (!stashed) return serverDraft
    const deviceDraft = restoreResponderFillDraft(stashed.draft, serverDraft.treated_plates)
    if (JSON.stringify(deviceDraft) === JSON.stringify(serverDraft)) {
      return serverDraft
    }
    setLocalSavedAt(stashed.savedAt)
    setRestoredFromDevice(true)
    return deviceDraft
  }

  // Device-local mirror. PRODUCT.md records no offline sync, so without this the
  // narrative in פירוט הטיפול exists only in RAM until an explicit tap.
  useEffect(() => {
    if (!ctx || !draft || readOnly) return

    const flush = () => {
      const current = draftRef.current
      if (!current || !ctxRef.current) return
      stashFillDraft(FILL_STASH_SCOPE, ctxRef.current.assignmentId, current, Date.now())
      setLocalSavedAt(Date.now())
    }
    stashLatest.current = flush

    if (stashTimer.current) clearTimeout(stashTimer.current)
    stashTimer.current = setTimeout(flush, FILL_STASH_DEBOUNCE_MS)

    return () => {
      if (stashTimer.current) clearTimeout(stashTimer.current)
    }
  }, [ctx, draft, readOnly])

  // A vehicle added after this assignment has to appear in בחירת רכב when the
  // responder comes back to the fill, even if the screen never remounted.
  useEffect(() => {
    if (loadState !== 'ready' || !userId || fillToken || readOnly) return
    const responderId = userId
    let active = true

    async function refreshVehicles() {
      const plateAtFetch = draftRef.current?.vehicle_plate ?? ''
      try {
        const choices = await fetchResponderVehicleChoices(
          responderId,
          plateAtFetch,
          ctxRef.current?.savedReport,
        )
        if (!active) return
        const plateNow = draftRef.current?.vehicle_plate ?? plateAtFetch
        const nextPlate = mergeFillVehicleChoices(plateNow, choices.options, choices.selectedPlate)
        setCtx((current) => {
          if (!current) return current
          if (JSON.stringify(current.vehicles) === JSON.stringify(choices.options)) return current
          return { ...current, vehicles: choices.options }
        })
        setDraft((current) => {
          if (!current || current.vehicle_plate === nextPlate) return current
          return { ...current, vehicle_plate: nextPlate }
        })
      } catch {
        // Keep the cars already listed.
      }
    }

    function onVisible() {
      if (document.visibilityState === 'visible') void refreshVehicles()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [fillToken, loadState, readOnly, userId])

  // A backgrounded WebView may never run another timer, so flush immediately.
  useEffect(() => {
    function flushNow() {
      if (document.visibilityState === 'hidden') stashLatest.current?.()
    }
    function flushOnHide() {
      stashLatest.current?.()
    }
    document.addEventListener('visibilitychange', flushNow)
    window.addEventListener('pagehide', flushOnHide)
    return () => {
      document.removeEventListener('visibilitychange', flushNow)
      window.removeEventListener('pagehide', flushOnHide)
    }
  }, [])

  function persistLocalDraft() {
    stashLatest.current?.()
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

  function patchDraft(patch: Partial<ResponderFillDraft>) {
    setDraft((current) => (current ? { ...current, ...patch } : current))
  }

  function patchOdometerStart(value: string) {
    if (!draft) return
    patchDraft({ odometer_start: value })
    // Clear as they type; judge on blur. A half-typed number is not a wrong number.
    setErrors((current) => ({
      ...current,
      odometer_start: undefined,
      odometer_end: undefined,
    }))
  }

  function patchOdometerEnd(value: string) {
    if (!draft) return
    patchDraft({ odometer_end: value })
    setErrors((current) => ({ ...current, odometer_end: undefined }))
  }

  /** Range check once the number is finished, so the field cannot flash red mid-entry. */
  function checkOdometerRange() {
    if (!draft) return
    const rangeError = odometerRangeError(draft.odometer_start, draft.odometer_end)
    setErrors((current) => ({ ...current, odometer_end: rangeError }))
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
    const result = commitTreatedPlate(
      draft.treated_plate_pending_type,
      draft.treated_plate_pending,
      draft.treated_plates,
    )
    if (!result.ok) {
      setErrors((current) => ({ ...current, treated_plates: result.error }))
      return
    }
    patchDraft({
      treated_plates: result.plates,
      treated_plate_pending: '',
      treated_plate_pending_type: DEFAULT_PLATE_TYPE,
    })
    setErrors((current) => ({ ...current, treated_plates: undefined }))
    enqueuePlateLookup(result.plate)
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

  async function runFillRules(
    nextDraft: ResponderFillDraft,
    mode: 'draft' | 'complete',
  ): Promise<boolean> {
    if (!ctx) return false
    // Null when coverage could not be read: then nobody is told a vehicle lacks a photo.
    const saved = await mediaSource.coverage(ctx.eventId)
    const coverage = saved ? withPendingPhotoLinks(saved, pendingMediaLinks.current) : null
    const rules = evaluateResponderFillSaveRules({
      draft: nextDraft,
      mode,
      allowedPlates: ctx.vehicles.map((vehicle) => vehicle.plate),
      totalKm: ctx.totalKm,
      unfinishedMediaDraftCount: unfinishedMediaDrafts,
      coveredPlateDigits: coverage,
      photoSkippedDigits: photoSkippedRef.current,
      unlinkedPhotoCount: unlinkedOwnPhotos.current,
      cancelled: ctx.is_cancelled,
    })
    if (rules.blocks.length > 0) {
      setErrors(mergeFieldErrors(rules.blocks))
      setSubmitAttempt((n) => n + 1)
      const message = rules.blocks[0]?.message
      const plateOnly =
        rules.blocks[0]?.fieldErrors &&
        'treated_plates' in rules.blocks[0].fieldErrors &&
        rules.blocks[0].fieldErrors.treated_plates != null &&
        message === rules.blocks[0].fieldErrors.treated_plates
      if (message && !plateOnly) show(message, 'alert')
      return false
    }
    if (rules.notifies.length > 0) {
      pendingSaveMode.current = mode
      setNotifyPrompt(rules.notifies)
      return false
    }
    return true
  }

  const onPendingLinksChange = useCallback((links: PendingMediaLink[]) => {
    pendingMediaLinks.current = links
  }, [])

  /**
   * A save replaces the report's vehicle rows. Link the photos that were waiting for
   * a vehicle, then let the gallery re-read every photo's links against the new rows.
   */
  async function linkPendingPhotos(eventId: string, assignmentId: string) {
    if (pendingMediaLinks.current.length > 0) {
      await mediaSource.linkPending(eventId, pendingMediaLinks.current, {
        eventResponderId: assignmentId,
      })
    }
    setVehiclesSavedTick((n) => n + 1)
  }

  async function onSaveDraft() {
    if (!ctx || !draft || readOnly) return
    const allowed = await runFillRules(draft, 'draft')
    if (!allowed) return
    setSavingDraft(true)
    setErrors({})
    const result = fillToken
      ? await saveFillByToken({ fillToken, mode: 'draft', draft })
      : await saveResponderFillDraft({
          assignmentId: ctx.assignmentId,
          eventId: ctx.eventId,
          draft,
          allowedPlates: ctx.vehicles.map((vehicle) => vehicle.plate),
          totalKm: ctx.totalKm,
          cancelled: ctx.is_cancelled,
        })
    if (result.ok) await linkPendingPhotos(ctx.eventId, ctx.assignmentId)
    setSavingDraft(false)
    if (!result.ok) {
      if (result.fieldErrors) setErrors(result.fieldErrors)
      show(result.error, 'alert')
      return
    }
    setCtx((current) =>
      current
        ? {
            ...current,
            participationStatus: 'in_progress',
            eventStatus:
              (result.eventStatus as ResponderFillContext['eventStatus'] | null) ??
              current.eventStatus,
          }
        : current,
    )
    show('הטיוטה נשמרה', 'done')
  }

  async function onComplete() {
    if (!ctx || !draft || readOnly) return
    const settled = settleTreatedPlatePending(
      draft.treated_plate_pending_type,
      draft.treated_plate_pending,
      draft.treated_plates,
      'complete',
    )
    if (!settled.ok) {
      // Field-level leftover plate copy already sits under the LP input — no toast.
      setErrors({ treated_plates: settled.error })
      setSubmitAttempt((n) => n + 1)
      return
    }
    const nextDraft = {
      ...draft,
      treated_plates: settled.plates,
      treated_plate_pending: '',
      treated_plate_pending_type: DEFAULT_PLATE_TYPE,
    }
    if (settled.committed) enqueuePlateLookup(settled.committed)
    patchDraft({
      treated_plates: settled.plates,
      treated_plate_pending: '',
      treated_plate_pending_type: DEFAULT_PLATE_TYPE,
    })
    const allowed = await runFillRules(nextDraft, 'complete')
    if (!allowed) return
    setCompleting(true)
    setErrors({})
    const result = fillToken
      ? await saveFillByToken({ fillToken, mode: 'complete', draft: nextDraft })
      : await completeResponderFill({
          assignmentId: ctx.assignmentId,
          eventId: ctx.eventId,
          draft: nextDraft,
          allowedPlates: ctx.vehicles.map((vehicle) => vehicle.plate),
          totalKm: ctx.totalKm,
          unfinishedMediaDraftCount: unfinishedMediaDrafts,
          cancelled: ctx.is_cancelled,
        })
    if (result.ok) await linkPendingPhotos(ctx.eventId, ctx.assignmentId)
    setCompleting(false)
    if (!result.ok) {
      if (result.fieldErrors) setErrors(result.fieldErrors)
      const plateOnly =
        result.fieldErrors?.treated_plates != null &&
        result.error === result.fieldErrors.treated_plates
      if (!plateOnly) show(result.error, 'alert')
      setSubmitAttempt((n) => n + 1)
      return
    }
    captureEvent('responder_fill_completed', {
      event_id: ctx.eventId,
      via_token: Boolean(fillToken),
    })
    if (ctx) clearFillDraft(FILL_STASH_SCOPE, ctx.assignmentId)
    show('הדיווח הושלם', 'done')

    // The one choreographed moment in the design system: the responder watches their
    // own stamp land on הושלם before leaving. Without this the record is stamped in
    // the database and never on screen, and the flow ends in disappearance.
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduceMotion) {
      onCompleted()
      return
    }
    setJustCompleted(true)
    setTimeout(onCompleted, STAMP_PRESS_HOLD_MS)
  }

  useRevealFirstError(submitAttempt)

  useDesktopFormSubmit(() => void onComplete(), {
    enabled:
      loadState === 'ready' &&
      Boolean(draft) &&
      !readOnly &&
      !completing &&
      !savingDraft,
  })

  if (loadState === 'shift_born') {
    return <ShiftBornFillPage eventId={eventId} onBack={onBack} onCompleted={onCompleted} />
  }

  if (loadState === 'denied' || loadState === 'error') {
    return (
      <EmptyState
        icon={<FileWarning size={40} strokeWidth={1.75} />}
        title={
          loadState === 'error'
            ? 'טעינת הדיווח נכשלה. בדקו את החיבור ונסו שוב.'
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

  // During the hold the server row is already done, but `ctx` is not refetched.
  // Show the landed state on the stamp only — flipping `ctx` would also flip
  // `readOnly` and swap the whole form to read-only mid-animation.
  // Through the email link the token is the identity, signed in or not.
  const mediaViewerId = fillToken ? linkResponderId : (user?.id ?? null)
  const mediaCanWrite = Boolean(mediaViewerId) && !ctx.is_cancelled

  const odometerUnit =
    readOnly && ctx.savedReport
      ? odometerUnitOf(ctx.savedReport.odometer_unit)
      : chosenOdometerUnit(ctx.vehicles, draft.vehicle_plate)
  const odometerLabels = odometerFieldLabels(odometerUnit)

  const { stamp, note: kmNote } = fillHeaderStatus({
    participationStatus: justCompleted ? 'done' : ctx.participationStatus,
    totalKm: ctx.totalKm,
    origin: ctx.origin,
    ended_at: ctx.ended_at,
  })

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
              <h1 className="t-title">השלמת התיעוד שלי</h1>
              {readOnly && ctx.participationStatus === 'done' ? (
                <p className="t-caption text-muted">
                  {ctx.finalized_at
                    ? `הדיווח הושלם ב־${formatDateTime(ctx.finalized_at)}. `
                    : 'הדיווח הושלם. '}
                  {kmNote ? `${kmNote}. ` : ''}
                  רק אחמ״ש יכול לערוך לאחר סיום.
                </p>
              ) : editingFinished && ctx.finalized_at ? (
                <p className="t-caption text-muted">
                  {`הדיווח הושלם ב־${formatDateTime(ctx.finalized_at)}. אפשר לערוך עד ${formatDateTime(new Date(Date.parse(ctx.finalized_at) + LOG_EDIT_WINDOW_MS))}.`}
                  {kmNote ? ` ${kmNote}.` : ''}
                </p>
              ) : readOnly ? null : localSavedAt ? (
                <p className="t-caption text-muted" aria-live="polite">
                  {`נשמר במכשיר ${fillDraftSavedLabel(localSavedAt)}`}
                </p>
              ) : (
                <p className="t-caption text-muted">
                  הפרטים נשמרים במכשיר עד לשליחה.
                </p>
              )}
            </div>
            <StampWithNote {...stamp} press={justCompleted} note={kmNote} />
          </div>
        </div>

        {restoredFromDevice && !readOnly ? (
          <p className="banner banner--info t-body" role="status">
            שוחזרו פרטים שנשמרו במכשיר ולא נשלחו. בדקו אותם ולחצו על סיום דיווח.
          </p>
        ) : null}

        {eventCancelledWhileOpen ? (
          <p className="banner banner--info t-body" role="status">
            {RESPONDER_FILL_CANCELLED_NOTE}
          </p>
        ) : eventClosedWhileOpen ? (
          <p className="banner banner--info t-body" role="status">
            האירוע נסגר. לא ניתן לערוך את הדיווח.
          </p>
        ) : null}

        <section className="card responder-fill__context">
          <Ledger>
            <LedgerRow label="תאריך" value={formatDate(ctx.event_date)} numeric />
            <LedgerRow
              label="מספר אירוע"
              value={ctx.police_event_id ?? undefined}
              numeric
            />
            <LedgerRow label="סוג אירוע" value={ctx.event_type_name ?? undefined} />
            {ctx.is_cancelled ? <LedgerRow label="בוטל" value="כן" /> : null}
            <LedgerRow label="כביש" value={ctx.road_name ?? undefined} />
            <LedgerRow label="מיקום" value={ctx.location ?? undefined} />
            <LedgerRow label="אחמ״ש" value={ctx.shift_lead_name ?? undefined} />
          </Ledger>
        </section>

        <section className="form-section responder-fill__section">
          <h2 className="form-section__heading">הפרטים שלי</h2>
          <div className="form-section__fields">
            {readOnly ? (
              <>
                <Ledger>
                  <LedgerRow
                    label="לוחית רישוי"
                    value={draft.vehicle_plate ? formatPlate(draft.vehicle_plate) : undefined}
                    numeric
                    isolate
                  />
                  <LedgerRow
                    label={odometerLabels.start}
                    value={odometerLedgerValue(draft.odometer_start)}
                    numeric
                  />
                  <LedgerRow
                    label={odometerLabels.end}
                    value={
                      odometerUnit === 'mi'
                        ? odometerLedgerValue(draft.odometer_end)
                        : odometerEndValue(
                            odometerReading(draft.odometer_start),
                            odometerReading(draft.odometer_end),
                          )
                    }
                    numeric={odometerUnit === 'mi'}
                  />
                  {odometerUnit === 'mi' ? (
                    <LedgerRow
                      label="סה״כ"
                      value={
                        odometerDelta(draft.odometer_start, draft.odometer_end) != null ? (
                          <OdometerDistance
                            start={draft.odometer_start}
                            end={draft.odometer_end}
                            unit={odometerUnit}
                          />
                        ) : undefined
                      }
                    />
                  ) : null}
                  <LedgerRow label="נתיב נסיעה" value={draft.route || undefined} />
                  <LedgerRow
                    label="פירוט הטיפול"
                    value={draft.treatment_detail || undefined}
                  />
                  <LedgerRow
                    label="מספרי כלי רכב"
                    value={
                      draft.treated_plates.length > 0 ? (
                        <TreatedPlateStack plates={draft.treated_plates} />
                      ) : undefined
                    }
                  />
                  <LedgerRow
                    label="הערות לטיפול"
                    value={draft.treatment_notes || undefined}
                  />
                </Ledger>
                <EventMediaGallery
                  eventId={ctx.eventId}
                  canWrite={mediaCanWrite}
                  showEmptyCopy={false}
                  viewerId={mediaViewerId}
                  error={errors.event_media}
                  onUnfinishedChange={setUnfinishedMediaDrafts}
                  dropUnfinishedTick={dropUnfinishedTick}
                  formVehicles={draft.treated_plates}
                  plateOwner={{ eventResponderId: ctx.assignmentId }}
                  source={mediaSource}
                />
              </>
            ) : (
              <>
                <SelectField
                  label="לוחית רישוי"
                  required={ctx.vehicles.length > 0}
                  placeholder="בחירת רכב"
                  value={draft.vehicle_plate}
                  disabled={ctx.vehicles.length === 0}
                  hint={ctx.vehicles.length === 0 ? NO_LINKED_VEHICLE_FILL_HINT : undefined}
                  error={errors.vehicle_plate}
                  options={ctx.vehicles.map((vehicle) => ({
                    value: vehicle.plate,
                    label: vehicle.model
                      ? `${formatPlate(vehicle.plate)} · ${vehicle.model}`
                      : formatPlate(vehicle.plate),
                  }))}
                  onChange={(event) => {
                    patchDraft({ vehicle_plate: event.target.value })
                    setErrors((current) => ({ ...current, vehicle_plate: undefined }))
                  }}
                />
                {odometerUnit === 'mi' ? (
                  <p className="banner banner--info t-body" role="status">
                    {MILES_VEHICLE_FILL_HINT}
                  </p>
                ) : null}
                <TextField
                  label={odometerLabels.start}
                  required={ctx.vehicles.length > 0}
                  numeric
                  inputMode="numeric"
                  value={draft.odometer_start}
                  error={errors.odometer_start}
                  onChange={(event) =>
                    patchOdometerStart(digitsOnly(event.target.value))
                  }
                  onBlur={checkOdometerRange}
                />
                <TextField
                  label={odometerLabels.end}
                  required={ctx.vehicles.length > 0}
                  numeric
                  inputMode="numeric"
                  value={draft.odometer_end}
                  error={errors.odometer_end}
                  onChange={(event) =>
                    patchOdometerEnd(digitsOnly(event.target.value))
                  }
                  onBlur={checkOdometerRange}
                />
                <OdometerTotal
                  start={draft.odometer_start}
                  end={draft.odometer_end}
                  unit={odometerUnit}
                  fieldError={errors.odometer_end}
                />
                <TextAreaField
                  label="נתיב נסיעה"
                  required
                  value={draft.route}
                  error={errors.route}
                  placeholder="דרך צומת X וכביש Y וכו'"
                  rows={4}
                  onChange={(event) => {
                    patchDraft({ route: event.target.value })
                    setErrors((current) => ({ ...current, route: undefined }))
                  }}
                />
                <TextAreaField
                  label="פירוט הטיפול"
                  required={!ctx.is_cancelled}
                  counter={
                    ctx.is_cancelled ? undefined : treatmentDetailCounter(draft.treatment_detail)
                  }
                  value={draft.treatment_detail}
                  error={errors.treatment_detail}
                  rows={5}
                  onChange={(event) => {
                    patchDraft({ treatment_detail: event.target.value })
                    setErrors((current) => ({ ...current, treatment_detail: undefined }))
                  }}
                />
                <TreatedPlatesField
                  plates={draft.treated_plates}
                  pending={draft.treated_plate_pending}
                  pendingType={draft.treated_plate_pending_type}
                  error={errors.treated_plates}
                  onPendingChange={(type, value) => {
                    patchDraft({ treated_plate_pending_type: type, treated_plate_pending: value })
                    setErrors((current) => ({ ...current, treated_plates: undefined }))
                  }}
                  onCommit={onCommitTreatedPlate}
                  onRemove={onRemoveTreatedPlate}
                  onLeftWhereChange={onLeftWhereChange}
                />
                <EventMediaGallery
                  eventId={ctx.eventId}
                  canWrite={mediaCanWrite}
                  showEmptyCopy={false}
                  viewerId={mediaViewerId}
                  error={errors.event_media}
                  onUnfinishedChange={setUnfinishedMediaDrafts}
                  dropUnfinishedTick={dropUnfinishedTick}
                  formVehicles={draft.treated_plates}
                  plateOwner={{ eventResponderId: ctx.assignmentId }}
                  onPendingLinksChange={onPendingLinksChange}
                  onUnlinkedOwnCountChange={onUnlinkedOwnCountChange}
                  vehiclesSavedTick={vehiclesSavedTick}
                  source={mediaSource}
                />
                <TextAreaField
                  label="הערות לטיפול"
                  value={draft.treatment_notes}
                  onChange={(event) => patchDraft({ treatment_notes: event.target.value })}
                />
              </>
            )}
          </div>
        </section>

        {readOnly ? null : (
          <FormStickyFooter>
            <div className="event-form__footer-actions event-form__footer-actions--side-by-side">
              {editingFinished ? (
                <Button loading={completing} loadingLabel="שומר…" onClick={() => void onComplete()}>
                  שמירת עדכון
                </Button>
              ) : (
                <>
                  <Button loading={completing} loadingLabel="שומר…" onClick={() => void onComplete()}>
                    סיום דיווח
                  </Button>
                  <Button
                    variant="secondary"
                    loading={savingDraft}
                    loadingLabel="שומר…"
                    disabled={completing}
                    onClick={() => void onSaveDraft()}
                  >
                    שמירת טיוטה
                  </Button>
                </>
              )}
            </div>
          </FormStickyFooter>
        )}
      </div>
      <EventSaveRulesDialog
        open={Boolean(notifyPrompt)}
        issues={notifyPrompt ?? []}
        onBack={() => {
          pendingSaveMode.current = null
          setNotifyPrompt(null)
        }}
        onProceed={() => {
          const mode = pendingSaveMode.current
          for (const digits of skippedPhotoDigits(notifyPrompt ?? [])) {
            photoSkippedRef.current.add(digits)
          }
          setNotifyPrompt(null)
          pendingSaveMode.current = null
          if (mode === 'complete') void onComplete()
          else void onSaveDraft()
        }}
      />
    </div>
  )
}

/** `30 מייל = 48 ק״מ` for a miles vehicle, the plain number otherwise. */
function OdometerDistance({ start, end, unit }: { start: string; end: string; unit: OdometerUnit }) {
  const distance = odometerDelta(start, end)
  if (distance == null) return null
  if (unit === 'km') return <span className="mono">{formatNumber(distance)}</span>
  return (
    <>
      <span className="mono">{formatNumber(distance)}</span> מייל ={' '}
      <strong>
        <span className="mono">{formatNumber(milesToKm(distance))}</span> ק״מ
      </strong>
    </>
  )
}

/** Live end − start. Hidden until both readings are numbers. Reversed pairs show the order error until the field itself does. */
function OdometerTotal({
  start,
  end,
  unit,
  fieldError,
}: {
  start: string
  end: string
  unit: OdometerUnit
  fieldError?: string
}) {
  if (odometerDelta(start, end) != null) {
    return (
      <p className="t-body" aria-live="polite">
        <span className="text-secondary">סה״כ</span>{' '}
        <OdometerDistance start={start} end={end} unit={unit} />
      </p>
    )
  }
  const reversed = odometerRangeError(start, end)
  if (!reversed || fieldError === reversed) return null
  return (
    <p className="field__hint field__hint--error" role="alert">
      {reversed}
    </p>
  )
}
