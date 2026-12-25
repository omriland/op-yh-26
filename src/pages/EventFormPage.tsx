import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Info, Plus, Search, Trash2, UserRound } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { fieldsMatchQuery, sortByCallsignForNumericQuery } from '../lib/searchQuery'
import {
  applyCancelledChange,
  applyLiveResponderProfiles,
  baselineAfterProfileRefresh,
  canClearEventCancelled,
  CANCELLED_CLEAR_ADMIN_ONLY,
  POLICE_EVENT_ID_DUPLICATE_ERROR,
  issueUnitEventId,
  UNIT_EVENT_BUTTON_LABEL,
  UNIT_EVENT_ID_LABEL,
  UNIT_EVENT_ISSUE_ERROR,
  UNIT_EVENT_TIP,
  policeEventIdSaveAction,
  cockpitIdentityDraftWarning,
  attachEventIdAfterFailedSave,
  fetchSameDayPoliceEventIdRows,
  deriveEventStatus,
  emptyEventDraft,
  eventCreateBlockedMessage,
  eventDraftBaselineSnapshot,
  eventMinimumHint,
  eventServerBaselineSnapshot,
  fetchAssignableUsers,
  fetchShiftLeadUsers,
  fetchEventForEdit,
  fetchEventLookups,
  saveLockedEventLeadKm,
  stripStoredTimeBaseline,
  canAssignResponder,
  validateEventMinimum,
  isOtherEventTypeId,
  BUS_LANE_LOCATION_MAX_LENGTH,
  EVENT_TYPE_DETAIL_MAX_LENGTH,
  LEAD_KM_MAX_DIGITS,
  PATROL_CALLSIGN_NUMBER_LABEL,
  PATROL_CALLSIGN_PREFIX_LABEL,
  PATROL_CALLSIGN_PREFIX_MAX_LENGTH,
  PATROL_CALLSIGN_NUMBER_MAX_LENGTH,
  STATION_MAX_LENGTH,
  formatPatrolCallsign,
  busLaneLocationForInput,
  leadKmForInput,
  patrolCallsignNumberForInput,
  patrolCallsignPrefixForInput,
  abandonedEmptyEventIdToDiscard,
  cockpitPageHideDiscardId,
  isAbandonedEmptyEventDraft,
  mergeAssignmentIds,
  NEW_RESPONDER_EMERGENCY_MEANS,
  NO_VEHICLE_KM_PLACEHOLDER,
  PICKER_NEEDS_VEHICLE_NOTE,
  pickerCandidates,
  pickerNeedsVehicleResponder,
  registerAbandonedEmptyEventHandler,
  eventResponderHasFilledFields,
  eventResponderRemoveConfirm,
  saveEventForm,
  totalTreatedQuantity,
  type AssignableUser,
  type EventFormDraft,
  type EventFormErrors,
  type EventLookups,
  type ResponderDraft,
} from '../lib/eventForm'
import {
  canViewerDeleteEvent,
  deleteEvent,
  deleteEventOnUnload,
  eventDeleteConfirmBody,
  eventDeleteConfirmTitle,
} from '../lib/events'
import { forgetDiscardedEventId, rememberDiscardedEventId } from '../lib/discardedEvents'
import { eventReleasedToResponders } from '../lib/eventResponderRelease'
import {
  RESPONDER_ADDED_HELD_TOAST,
  RESPONDERS_HELD_FOR_POLICE_ID_NOTE,
} from '../lib/eventIncomplete'
import { viewerStamp } from '../lib/status'
import { isUnitEventId, monoClass, policeEventIdForInput, POLICE_EVENT_ID_MAX_LENGTH } from '../lib/format'
import { Avatar } from '../components/ui/Avatar'
import { Button, IconButton } from '../components/ui/Button'
import { Checkbox } from '../components/ui/Checkbox'
import { CounterStepper } from '../components/ui/CounterStepper'
import { AlertDialog } from '../components/ui/AlertDialog'
import { Dialog } from '../components/ui/Dialog'
import { EmptyState } from '../components/ui/EmptyState'
import { FieldNote } from '../components/ui/FieldNote'
import { HoverTip } from '../components/ui/HoverTip'
import { FormStickyFooter } from '../components/ui/FormStickyFooter'
import { SelectField } from '../components/ui/SelectField'
import { StampChip } from '../components/ui/StampChip'
import { TextAreaField } from '../components/ui/TextAreaField'
import { DateField } from '../components/ui/DateField'
import { TextField } from '../components/ui/TextField'
import { TimeField } from '../components/ui/TimeField'
import { Toggle } from '../components/ui/Toggle'
import { EventListSkeleton } from '../components/ui/Skeleton'
import { captureEvent } from '../lib/posthog'
import { useToast } from '../components/ui/Toast'
import { useDesktopFormSubmit } from '../lib/useDesktopFormSubmit'
import { useRevealFirstError } from '../lib/revealFirstError'
import { useIsDesktop } from '../lib/useMediaQuery'
import { over60kmHint } from '../lib/eventFreeze'
import {
  EVENT_FORM_STASH_DEBOUNCE_MS,
  applyStashedEventDraft,
  clearEventFormStash,
  eventFormStashForRoute,
  readEventFormStash,
  shouldKeepLiveCreateDraft,
  stashEventFormDraft,
} from '../lib/eventFormStash'
import {
  applyDistrictChangeLocation,
  applyDistrictChangeRoad,
  districtCodeById,
  districtNeedsStation,
  needsPlacesLocation,
  shouldClearLocationOnDistrictChange,
} from '../lib/systemDistricts'
import {
  COCKPIT_AUTOSAVE_MS,
  COCKPIT_CLICK_TO_EDIT,
  COCKPIT_ENRICHMENTS_REFRESH_MS,
} from '../lib/cockpit'
import { eventMayHaveEnrichments } from '../lib/eventEnrichments'
import { EventEnrichments } from '../components/events/EventEnrichments'
import { LocationPlacesField } from '../components/events/LocationPlacesField'
import { EventShiftLeadsFields } from '../components/events/EventShiftLeadsFields'
import { EVENT_FORM_LEADS_SECTION } from '../lib/eventShiftLeads'
import {
  defaultNewMainId,
  fetchEventIsShiftBorn,
  isOtherLeadInResponderPicker,
  leadSelfAssignMode,
  newMainCandidates,
  runLeadSelfAssign,
  SHIFT_EVENT_SELF_ASSIGN_MESSAGE,
} from '../lib/leadSelfAssign'
import { startResponderTracking } from '../lib/liveTrackApi'
import { LeadSelfAssignDialog } from '../components/events/LeadSelfAssignDialog'
import {
  applyLeadMapPin,
  applyLocationFieldChange,
  emptyLocationPinMeta,
  locationPinIsLocked,
} from '../lib/locationPin'
import { roadIdAfterJunctionSelection } from '../lib/highwayJunctions'
import {
  FOREIGN_EVENT_EDIT_BODY,
  FOREIGN_EVENT_EDIT_CANCEL,
  FOREIGN_EVENT_EDIT_CONFIRM,
  foreignEventEditLeadName,
  foreignEventEditTitle,
  isForeignShiftLeadEvent,
  shiftLeadIdForForeignEdit,
} from '../lib/foreignEventEdit'
import {
  ASSIGNED_VOLUNTEER_EVENT_EDIT_ERROR,
  isAssignedVolunteerEventEditBlocked,
} from '../lib/assignedVolunteerEventEdit'
import { AssignedVolunteerEditBlockedDialog } from '../components/events/AssignedVolunteerEditBlockedDialog'
import { jointConfirmKey, jointEventNumber } from '../lib/jointEvents'
import { JointEventConfirmDialog } from '../components/events/JointEventConfirmDialog'
import { EventSaveRulesDialog } from '../components/events/EventSaveRulesDialog'
import {
  EVENT_EDIT_LOCKED_TOOLTIP,
  isEventEditAgeLocked,
  lockedLeadKmFillable,
  lockedLeadKmWrites,
} from '../lib/eventEditLock'
import {
  evaluateEventFormSaveRules,
  mergeFieldErrors,
  type SaveRuleIssue,
} from '../lib/eventSaveRules'

type EventFormPageProps = {
  eventId?: string
  /** Expand + scroll this assigned responder when the form opens. */
  focusResponderId?: string
  /** Inbox embed: no back/save chrome, persist incomplete drafts. */
  variant?: 'page' | 'cockpit'
  onCancel: (result?: { discarded?: boolean }) => void
  onSaved: (eventId: string) => void
  /** Keep parent route in sync after the first autosave creates the row. */
  onEventId?: (eventId: string) => void
  /** Quiet persist — refresh the גלגלת without leaving the form. */
  onPersisted?: (eventId: string) => void
  /** Cockpit map drop — apply a shift-lead pin without changing כביש / מיקום text. */
  locationPinDrop?: { eventId: string; lat: number; lng: number; nonce: number } | null
  /** Cockpit: the stage is writable. Selecting a reel row starts locked. */
  cockpitEditing?: boolean
  onRequestCockpitEdit?: () => void
  /** Cockpit: close the foreign-edit confirm without leaving the stage. */
  onDismissForeignEdit?: () => void
}

type SavePulse = 'idle' | 'saving' | 'saved' | 'error'

type PersistOptions = {
  navigate?: boolean
  revealErrors?: boolean
  /** Save the assignment even when סוג אירוע is still empty. */
  allowPartial?: boolean
  overnightOk?: boolean
  futureDateOk?: boolean
  /** The lead self-assign flow runs its own save while other saves are held. */
  duringSelfAssign?: boolean
}

const SELF_ASSIGN_NOT_SAVED_MESSAGE = 'האירוע לא נשמר, לכן לא נרשמת ככונן. נסו שוב.'
const SELF_ASSIGN_RELOAD_FAILED_MESSAGE =
  'נרשמת ככונן, אך טעינת האירוע נכשלה. רעננו את העמוד.'

export function EventFormPage({
  eventId,
  focusResponderId,
  variant = 'page',
  onCancel,
  onSaved,
  onEventId,
  onPersisted,
  locationPinDrop,
  cockpitEditing = false,
  onRequestCockpitEdit,
  onDismissForeignEdit,
}: EventFormPageProps) {
  const { user, profile, roles, session } = useAuth()
  const accessTokenRef = useRef<string | null>(null)
  accessTokenRef.current = session?.access_token ?? null
  const { show } = useToast()
  const isDesktop = useIsDesktop()
  const isAdmin = roles.includes('admin')
  const canManage =
    isAdmin || roles.includes('shift_lead') || roles.includes('super_admin')
  const canClearCancelled = canClearEventCancelled(roles)
  // אירוע יחידתי is offered only on a form a lead opened to create an event.
  const [openedToCreate] = useState(() => !eventId)
  const canIssueUnitEventId = openedToCreate && canManage
  const [issuingUnitId, setIssuingUnitId] = useState(false)
  const phoneLayout = variant !== 'cockpit' && !isDesktop
  const assignSearchRef = useRef<HTMLInputElement>(null)
  const assignSectionRef = useRef<HTMLDivElement>(null)

  const [lookups, setLookups] = useState<EventLookups | null>(null)
  const [roster, setRoster] = useState<AssignableUser[]>([])
  const [shiftLeadUsers, setShiftLeadUsers] = useState<AssignableUser[]>([])
  const [draft, setDraft] = useState<EventFormDraft | null>(null)
  const [baseline, setBaseline] = useState<string>('')
  const [previousIsCancelled, setPreviousIsCancelled] = useState(false)
  const [loadState, setLoadState] = useState<
    'loading' | 'ready' | 'denied' | 'assigned_blocked' | 'age_locked'
  >('loading')
  const [errors, setErrors] = useState<EventFormErrors>({})
  /** Bumped on every failed submit so an identical second failure still re-focuses. */
  const [submitAttempt, setSubmitAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [savePulse, setSavePulse] = useState<SavePulse>('idle')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerQuery, setPickerQuery] = useState('')
  const [leaveConfirm, setLeaveConfirm] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  /** Set once מחיקה is confirmed: no save may write the event again. */
  const discardedRef = useRef(false)
  /** Whether the event has an העשרה, saved or being written. Null until the server answered. */
  const hasEnrichmentsRef = useRef<boolean | null>(null)
  const rememberHasEnrichments = useCallback((hasEnrichments: boolean) => {
    hasEnrichmentsRef.current = hasEnrichments
  }, [])
  const [removeTarget, setRemoveTarget] = useState<ResponderDraft | null>(null)
  const [notifyPrompt, setNotifyPrompt] = useState<{
    issues: SaveRuleIssue[]
    options?: PersistOptions
  } | null>(null)
  const [jointPrompt, setJointPrompt] = useState<{ options?: PersistOptions } | null>(null)
  /** The date and number the lead already confirmed as a joint event. */
  const jointConfirmedKey = useRef<string | null>(null)
  const [sheetResponderKey, setSheetResponderKey] = useState<string | null>(null)
  const [foreignEditAcked, setForeignEditAcked] = useState(false)
  /** Main אחמ״ש already stored. Empty until the first save, so a creator who
   * picks someone else is still the owner of this visit. */
  const [savedForeignLeadId, setSavedForeignLeadId] = useState('')
  const savedForeignLeadIdRef = useRef('')
  const [assignedVolunteerBlocked, setAssignedVolunteerBlocked] = useState(false)
  const [assignedEditDialog, setAssignedEditDialog] = useState(false)
  const [selfAssignPromptOpen, setSelfAssignPromptOpen] = useState(false)
  const [selfAssignBusy, setSelfAssignBusy] = useState(false)
  const [eventIsShiftBorn, setEventIsShiftBorn] = useState(false)
  const cockpitPreviewing =
    variant === 'cockpit' && (!cockpitEditing || assignedVolunteerBlocked)
  const cockpitPreviewingRef = useRef(cockpitPreviewing)
  cockpitPreviewingRef.current = cockpitPreviewing

  const draftRef = useRef<EventFormDraft | null>(null)
  const foreignEditAckedRef = useRef(false)
  const assignedVolunteerBlockedRef = useRef(false)
  const lookupsRef = useRef<EventLookups | null>(null)
  const baselineRef = useRef('')
  const saveChain = useRef(Promise.resolve())
  const selfAssignHoldsSavesRef = useRef(false)
  const savedTimer = useRef<number | null>(null)
  const skipReloadForId = useRef<string | null>(null)
  const overnightConfirmed = useRef(new Set<string>())
  const initialDateRef = useRef('')
  const lastPersistedPoliceIdRef = useRef('')
  const stashLatest = useRef<(() => void) | null>(null)
  const stashTimer = useRef<number | null>(null)

  useEffect(() => {
    draftRef.current = draft
  }, [draft])

  useEffect(() => {
    lookupsRef.current = lookups
  }, [lookups])

  useEffect(() => {
    baselineRef.current = baseline
  }, [baseline])

  useEffect(() => {
    foreignEditAckedRef.current = false
    setForeignEditAcked(false)
    assignedVolunteerBlockedRef.current = false
    setAssignedVolunteerBlocked(false)
    setAssignedEditDialog(false)
    setNotifyPrompt(null)
    setJointPrompt(null)
    jointConfirmedKey.current = null
  }, [eventId])

  const userId = user?.id
  const leadName = profile?.full_name
  const leadCallsign = profile?.callsign

  useEffect(() => {
    if (!canManage || !userId || !leadName || !leadCallsign) {
      setLoadState('denied')
      return
    }

    // Autosave creates the row then parent sets eventId — don't wipe the live form.
    if (eventId && skipReloadForId.current === eventId) {
      skipReloadForId.current = null
      return
    }
    if (eventId && draftRef.current?.id === eventId && loadState === 'ready') {
      return
    }
    // Create form: keep in-memory typing across auth TOKEN_REFRESHED / profile
    // object churn when the user switches browser tabs.
    if (
      shouldKeepLiveCreateDraft({
        eventId,
        loadState,
        draft: draftRef.current,
        initialEventDate: initialDateRef.current,
        originalShiftLeadId: userId,
      })
    ) {
      return
    }

    let active = true
    setLoadState('loading')

    Promise.all([
      fetchEventLookups(),
      fetchAssignableUsers(),
      fetchShiftLeadUsers().catch(() => [] as AssignableUser[]),
      eventId ? fetchEventForEdit(eventId) : Promise.resolve(null),
    ])
      .then(([nextLookups, nextRoster, nextLeads, existing]) => {
        if (!active) return
        if (eventId && !existing) {
          assignedVolunteerBlockedRef.current = false
          setAssignedVolunteerBlocked(false)
          setLoadState('denied')
          return
        }
        const savedLeadId = existing?.shift_lead_id?.trim() ?? ''
        savedForeignLeadIdRef.current = savedLeadId
        setSavedForeignLeadId(savedLeadId)
        const blocked = Boolean(
          existing &&
            isAssignedVolunteerEventEditBlocked({
              viewerId: userId,
              responderIds: existing.responders.map((row) => row.responder_id),
              secondaryLeadIds: existing.secondary_leads.map((row) => row.user_id),
              roles,
            }),
        )
        assignedVolunteerBlockedRef.current = blocked
        setAssignedVolunteerBlocked(blocked)
        if (blocked && variant !== 'cockpit') {
          setLoadState('assigned_blocked')
          return
        }
        const ageLocked = Boolean(
          existing &&
            !blocked &&
            isEventEditAgeLocked({ createdAt: existing.created_at, roles }),
        )
        if (existing && ageLocked) {
          const cleanExisting = stripStoredTimeBaseline(existing)
          setLookups(nextLookups)
          setRoster(nextRoster)
          setShiftLeadUsers(nextLeads)
          draftRef.current = cleanExisting
          initialDateRef.current = cleanExisting.event_date
          overnightConfirmed.current.clear()
          lastPersistedPoliceIdRef.current = cleanExisting.police_event_id
          setDraft(cleanExisting)
          setPreviousIsCancelled(cleanExisting.is_cancelled)
          const snapshot = eventDraftBaselineSnapshot(cleanExisting)
          baselineRef.current = snapshot
          setBaseline(snapshot)
          setLoadState('age_locked')
          return
        }
        setLookups(nextLookups)
        setRoster(nextRoster)
        setShiftLeadUsers(nextLeads)
        let nextDraft =
          existing ??
          emptyEventDraft({
            id: userId,
            full_name: leadName,
            callsign: leadCallsign,
          })
        const serverSnapshot = existing
          ? eventServerBaselineSnapshot(nextDraft)
          : eventDraftBaselineSnapshot(nextDraft)
        nextDraft = stripStoredTimeBaseline(nextDraft)
        const stashed = applyStashedEventDraft(
          nextDraft,
          eventFormStashForRoute(
            eventId ?? null,
            readEventFormStash(userId, eventId ?? null, Date.now()),
          ),
        )
        if (
          stashed &&
          eventDraftBaselineSnapshot(stashed) !== eventDraftBaselineSnapshot(nextDraft) &&
          !isAbandonedEmptyEventDraft(stashed, nextDraft.event_date, userId)
        ) {
          nextDraft = stripStoredTimeBaseline(stashed)
        }
        if (focusResponderId) {
          nextDraft = {
            ...nextDraft,
            responders: nextDraft.responders.map((row) =>
              row.responder_id === focusResponderId ? { ...row, expanded: true } : row,
            ),
          }
        }
        draftRef.current = nextDraft
        initialDateRef.current = existing
          ? nextDraft.event_date
          : emptyEventDraft({
              id: userId,
              full_name: leadName,
              callsign: leadCallsign,
            }).event_date
        overnightConfirmed.current.clear()
        lastPersistedPoliceIdRef.current = nextDraft.police_event_id
        setDraft(nextDraft)
        setPreviousIsCancelled(nextDraft.is_cancelled)
        // A restored device copy is not saved yet. Baseline stays the server
        // row so the debounce writes those details instead of pretending it did.
        baselineRef.current = serverSnapshot
        setBaseline(serverSnapshot)
        setLoadState('ready')
      })
      .catch(() => {
        if (active) setLoadState('denied')
      })

    return () => {
      active = false
    }
    // Depend on stable identity fields — not user/profile object refs.
    // Supabase TOKEN_REFRESHED rebuilds those objects on tab focus and used to
    // wipe an in-progress אירוע חדש.
    // loadState intentionally omitted — only boot / switch eventId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManage, eventId, userId, leadName, leadCallsign, focusResponderId, variant, roles])

  const assignedResponderIds = draft?.responders.map((row) => row.responder_id).join(',') ?? ''

  // A car (or a renamed callsign) added after assignment has to reach this form
  // without waiting for a full reload. The device stash must not freeze the old flag.
  useEffect(() => {
    if (loadState !== 'ready' || !assignedResponderIds) return
    let active = true

    async function refreshAssignedProfiles() {
      try {
        const people = await fetchAssignableUsers()
        if (!active) return
        setRoster(people)
        const current = draftRef.current
        if (!current) return
        const responders = applyLiveResponderProfiles(current.responders, people)
        if (responders === current.responders) return
        if (draftRef.current !== current) {
          setDraft((latest) => {
            if (!latest) return latest
            const merged = applyLiveResponderProfiles(latest.responders, people)
            if (merged === latest.responders) return latest
            const mergedDraft = { ...latest, responders: merged }
            draftRef.current = mergedDraft
            return mergedDraft
          })
          return
        }
        const next = { ...current, responders }
        draftRef.current = next
        const nextBaseline = baselineAfterProfileRefresh(baselineRef.current, current, next)
        if (nextBaseline) {
          baselineRef.current = nextBaseline
          setBaseline(nextBaseline)
        }
        setDraft(next)
      } catch {
        // Keep the names and vehicle flags already on the form.
      }
    }

    void refreshAssignedProfiles()

    function onVisible() {
      if (document.visibilityState === 'visible') void refreshAssignedProfiles()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [assignedResponderIds, loadState])

  useEffect(() => {
    if (loadState !== 'ready' || !focusResponderId) return
    if (phoneLayout) {
      const row = draftRef.current?.responders.find(
        (item) => item.responder_id === focusResponderId,
      )
      if (row) setSheetResponderKey(row.key)
      return
    }
    const node = document.querySelector(
      `[data-responder-id="${CSS.escape(focusResponderId)}"]`,
    )
    node?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [loadState, focusResponderId, phoneLayout])

  const dirty = draft ? eventDraftBaselineSnapshot(draft) !== baseline : false

  const pickerNeedsVehicle = draft ? pickerNeedsVehicleResponder(draft.responders, roster) : false
  const pickerPool = useMemo(
    () => (draft ? pickerCandidates(draft.responders, roster) : []),
    [draft, roster],
  )
  const pickerOptions = useMemo(() => {
    const needle = pickerQuery.trim()
    const matches = needle
      ? pickerPool.filter((person) => fieldsMatchQuery([person.full_name, person.callsign], needle))
      : pickerPool
    return sortByCallsignForNumericQuery(matches, needle)
  }, [pickerPool, pickerQuery])

  const responderIdList = draft?.responders.map((row) => row.responder_id) ?? []
  const secondaryLeadIdList = (draft?.secondary_leads ?? []).map((row) => row.user_id)
  const selfAssignMode = leadSelfAssignMode({
    viewerId: user?.id ?? '',
    mainLeadId: draft?.shift_lead_id ?? '',
    secondaryLeadIds: secondaryLeadIdList,
  })
  const newMainChoices = newMainCandidates({
    viewerId: user?.id ?? '',
    secondaries: draft?.secondary_leads ?? [],
    shiftLeads: shiftLeadUsers,
    responderIds: responderIdList,
  })

  useEffect(() => {
    const savedId = draft?.id
    if (!savedId) {
      setEventIsShiftBorn(false)
      return
    }
    let active = true
    void fetchEventIsShiftBorn(savedId).then((isShiftBorn) => {
      if (active) setEventIsShiftBorn(isShiftBorn)
    })
    return () => {
      active = false
    }
  }, [draft?.id])

  function isLeadBlockedInPicker(personId: string): boolean {
    if (eventIsShiftBorn || !draft) return false
    return isOtherLeadInResponderPicker({
      viewerId: user?.id ?? '',
      mainLeadId: draft.shift_lead_id ?? '',
      secondaryLeadIds: secondaryLeadIdList,
      personId,
    })
  }

  function markSavedPulse() {
    setSavePulse('saved')
    if (savedTimer.current) window.clearTimeout(savedTimer.current)
    savedTimer.current = window.setTimeout(() => setSavePulse('idle'), 1600)
  }

  async function confirmDeleteEvent() {
    if (saving) return
    setSaving(true)
    discardedRef.current = true
    // A save already running may still be creating the row; let it finish first.
    await saveChain.current
    const eventId = draftRef.current?.id
    if (eventId) {
      const result = await deleteEvent(eventId)
      if (!result.ok) {
        discardedRef.current = false
        setSaving(false)
        show(result.error, 'alert')
        return
      }
      rememberDiscardedEventId(eventId)
    }
    if (user) clearEventFormStash(user.id, eventId)
    setSaving(false)
    setConfirmDelete(false)
    if (eventId) show('האירוע נמחק', 'done')
    onCancel({ discarded: true })
  }

  function untouchedEmptyEventId(): string | null {
    return abandonedEmptyEventIdToDiscard(
      draftRef.current,
      initialDateRef.current,
      user?.id,
      hasEnrichmentsRef.current === true,
    )
  }

  async function discardIfAbandonedEmpty(): Promise<boolean> {
    const current = draftRef.current
    const eventId = untouchedEmptyEventId()
    if (!current || !eventId) return false
    // Leaving does not wait for this delete; hide the row from a list fetched meanwhile.
    rememberDiscardedEventId(eventId)
    const mayHaveEnrichments = await eventMayHaveEnrichments(eventId)
    // Asked again: the form stays open while the server answers.
    if (mayHaveEnrichments || untouchedEmptyEventId() !== eventId) {
      forgetDiscardedEventId(eventId)
      return false
    }
    const result = await deleteEvent(eventId)
    if (!result.ok) {
      forgetDiscardedEventId(eventId)
      return false
    }
    if (user) clearEventFormStash(user.id, eventId)
    const cleared = { ...current, id: undefined }
    draftRef.current = cleared
    setDraft(cleared)
    return true
  }

  function finishAfterSave(eventIdSaved: string, options?: PersistOptions) {
    if (user) clearEventFormStash(user.id, eventIdSaved)
    captureEvent('event_saved', {
      event_id: eventIdSaved,
      action: 'save',
    })
    show('האירוע נשמר', 'done')
    if (options?.navigate) {
      onSaved(eventIdSaved)
    }
  }

  function presentLockedKmScreen(stored: EventFormDraft, dirty: EventFormDraft) {
    const next: EventFormDraft = {
      ...stored,
      responders: stored.responders.map((row) => {
        if (!lockedLeadKmFillable({ hasVehicle: row.hasVehicle, totalKm: row.total_km })) return row
        const typed = dirty.responders.find(
          (item) => item.assignmentId && item.assignmentId === row.assignmentId,
        )
        if (!typed) return row
        return { ...row, total_km: typed.total_km }
      }),
    }
    draftRef.current = next
    setDraft(next)
    const snapshot = eventDraftBaselineSnapshot(stored)
    baselineRef.current = snapshot
    setBaseline(snapshot)
    setErrors({})
    setSavePulse('idle')
    setLoadState('age_locked')
  }

  async function persistLockedKm() {
    const current = draftRef.current
    if (!current || !user) return
    const stored = parseStoredDraft(baselineRef.current, current)
    const writes = lockedLeadKmWrites({
      stored: stored.responders.map(toLockedKmRow),
      responders: current.responders.map(toLockedKmRow),
    })
    if (writes.length === 0) return
    setSaving(true)
    const result = await saveLockedEventLeadKm(writes, { cancelled: stored.is_cancelled })
    setSaving(false)
    if (!result.ok) {
      show(result.error, 'alert')
      return
    }
    const written = new Map(writes.map((row) => [row.assignmentId, String(row.totalKm)]))
    const applyWritten = (rows: EventFormDraft['responders']) =>
      rows.map((row) => {
        const nextKm = row.assignmentId ? written.get(row.assignmentId) : undefined
        return nextKm == null ? row : { ...row, total_km: nextKm }
      })
    const nextStored: EventFormDraft = { ...stored, responders: applyWritten(stored.responders) }
    const nextDraft: EventFormDraft = { ...current, responders: applyWritten(current.responders) }
    const snapshot = eventDraftBaselineSnapshot(nextStored)
    baselineRef.current = snapshot
    setBaseline(snapshot)
    draftRef.current = nextDraft
    setDraft(nextDraft)
    show('האירוע נשמר', 'done')
  }

  function persistLatest(options?: PersistOptions): Promise<boolean> {
    if (!user) return Promise.resolve(false)

    const run = async () => {
      const current = draftRef.current
      const currentLookups = lookupsRef.current
      if (!current || !currentLookups) return false
      if (discardedRef.current) return false
      if (selfAssignHoldsSavesRef.current && !options?.duringSelfAssign) return false
      if (cockpitPreviewingRef.current) return false
      if (assignedVolunteerBlockedRef.current) {
        show(ASSIGNED_VOLUNTEER_EVENT_EDIT_ERROR, 'alert')
        return false
      }
      if (current.id && isEventEditAgeLocked({ createdAt: current.created_at, roles })) {
        presentLockedKmScreen(parseStoredDraft(baselineRef.current, current), current)
        return false
      }
      if (
        isForeignShiftLeadEvent({
          viewerId: user.id,
          shiftLeadId: shiftLeadIdForForeignEdit({
            viewerId: user.id,
            savedShiftLeadId: savedForeignLeadIdRef.current,
          }),
        }) &&
        !foreignEditAckedRef.current
      ) {
        return false
      }

      const snapshot = eventDraftBaselineSnapshot(current)
      if (
        isAbandonedEmptyEventDraft(current, initialDateRef.current, user.id) &&
        !options?.navigate &&
        !options?.revealErrors
      ) {
        setSavePulse('idle')
        return true
      }
      // Autosave often already flushed (e.g. after הקצאת מתנדב). Explicit
      // שמירת אירוע must still confirm + leave the form.
      // A number held back by the joint confirm is in the snapshot but not saved.
      const numberHeldBack =
        jointEventNumber(current.police_event_id) !==
        jointEventNumber(lastPersistedPoliceIdRef.current)
      if (snapshot === baselineRef.current && current.id && !numberHeldBack) {
        clearEventFormStash(user.id, current.id)
        if (options?.navigate) {
          markSavedPulse()
          finishAfterSave(current.id, options)
        }
        return true
      }

      const explicitSave = Boolean(
        options?.navigate ||
          (options?.revealErrors && !options?.allowPartial),
      )
      // Background saves, and attaching a כונן, persist without סוג אירוע.
      // The explicit buttons still require the full minimum.
      const allowPartial = Boolean(options?.allowPartial) || variant === 'cockpit' || !explicitSave
      const rules = evaluateEventFormSaveRules({
        draft: current,
        districts: currentLookups.districts,
        roads: currentLookups.roads,
        allowPartial,
        roles,
        canClearCancelled,
        previousIsCancelled,
        treatedTotal: totalTreatedQuantity(current.responders),
        assignedVolunteerBlocked: assignedVolunteerBlockedRef.current,
        futureDateOk: options?.futureDateOk,
        overnightOk: options?.overnightOk || overnightConfirmed.current.has('event'),
        lastSavedDate: lastSavedEventDate(baselineRef.current, initialDateRef.current),
      })
      if (rules.blocks.length > 0) {
        const persistErrors = mergeFieldErrors(rules.blocks)
        // Don't create a row until a date is set; stay quiet on background autosave.
        if (!current.id && !options?.navigate && !options?.revealErrors) {
          setSavePulse('idle')
          return false
        }
        setErrors(persistErrors)
        setSavePulse('error')
        if (options?.navigate || options?.revealErrors) {
          show(rules.blocks[0]?.message ?? eventCreateBlockedMessage(persistErrors), 'alert')
          setSubmitAttempt((n) => n + 1)
        }
        return false
      }

      if (rules.notifies.length > 0) {
        setNotifyPrompt({ issues: rules.notifies, options })
        setSavePulse('idle')
        return false
      }

      let draftToSave = current
      let policeIdBlocked = false
      if (current.police_event_id.trim()) {
        try {
          const existing = await fetchSameDayPoliceEventIdRows({
            eventDate: current.event_date,
            policeEventId: current.police_event_id,
          })
          const action = policeEventIdSaveAction({
            variant: allowPartial ? 'cockpit' : 'full',
            eventDate: current.event_date,
            policeEventId: current.police_event_id,
            currentEventId: current.id,
            viewerLeadId: user.id,
            lastSavedPoliceEventId: lastPersistedPoliceIdRef.current,
            existing,
          })
          if (action.kind === 'resume') {
            draftToSave = { ...current, id: action.eventId }
          } else if (action.kind === 'strip') {
            policeIdBlocked = true
            draftToSave = { ...current, police_event_id: action.policeEventId }
          } else if (action.kind === 'confirm_joint') {
            if (jointConfirmedKey.current !== jointConfirmKey(current.event_date, current.police_event_id)) {
              if (explicitSave) {
                setJointPrompt({ options })
                setSavePulse('idle')
                return false
              }
              // Background saves never ask: keep saving everything else and
              // hold the number until an explicit save confirms it.
              draftToSave = { ...current, police_event_id: lastPersistedPoliceIdRef.current }
            }
          } else if (action.kind === 'block') {
            // The full form has an explicit save, so stop and let the lead fix
            // the number instead of quietly dropping it like the cockpit does.
            setErrors({ police_event_id: POLICE_EVENT_ID_DUPLICATE_ERROR })
            setSavePulse('error')
            setSubmitAttempt((n) => n + 1)
            show(POLICE_EVENT_ID_DUPLICATE_ERROR, 'alert')
            return false
          }
        } catch {
          setSavePulse('error')
          setErrors((prev) => ({
            ...prev,
            police_event_id: 'שמירת האירוע נכשלה. בדקו את החיבור ונסו שוב.',
          }))
          if (options?.navigate || options?.revealErrors) {
            show('שמירת האירוע נכשלה. בדקו את החיבור ונסו שוב.', 'alert')
          }
          return false
        }
      }

      overnightConfirmed.current.add('event')

      setSavePulse('saving')
      const result = await saveEventForm({
        draft: draftToSave,
        shiftLeadId: user.id,
        viewerId: user.id,
        roles,
        vehicleKinds: currentLookups.vehicleKinds,
        districts: currentLookups.districts,
        roads: currentLookups.roads,
        eventTypes: currentLookups.eventTypes,
        canClearCancelled,
        previousIsCancelled,
        allowPartial,
        previous: baselineRef.current
          ? parseStoredDraft(baselineRef.current, current)
          : null,
      })

      if (!result.ok) {
        if (result.error === EVENT_EDIT_LOCKED_TOOLTIP && current.id) {
          presentLockedKmScreen(parseStoredDraft(baselineRef.current, current), draftRef.current ?? current)
          return false
        }
        const recovered = attachEventIdAfterFailedSave(
          draftRef.current ?? current,
          result.eventId ?? draftToSave.id,
        )
        if (recovered.id && recovered.id !== current.id) {
          draftRef.current = recovered
          setDraft(recovered)
          skipReloadForId.current = recovered.id
          onEventId?.(recovered.id)
        }
        if (result.fieldErrors) setErrors(result.fieldErrors)
        setSavePulse('error')
        if (
          options?.navigate ||
          options?.revealErrors ||
          options?.overnightOk
        ) {
          show(result.error, 'alert')
        }
        return false
      }
      setErrors(
        policeIdBlocked ? { police_event_id: POLICE_EVENT_ID_DUPLICATE_ERROR } : {},
      )
      lastPersistedPoliceIdRef.current = draftToSave.police_event_id
      setPreviousIsCancelled(current.is_cancelled)
      if (result.trackingStopFailed) {
        show('עצירת מעקב המיקום נכשלה. האירוע נשמר.', 'alert')
      }
      if (result.trackingStartFailed) {
        show('שליחת מעקב המיקום נכשלה. האירוע נשמר.', 'alert')
      }

      // Merge server ids into the *latest* draft — never replace with the pre-await
      // snapshot (stepper taps during save would otherwise get wiped).
      const latest = draftRef.current ?? current
      const savedWithIds: EventFormDraft = {
        ...current,
        id: result.eventId,
        status: result.status,
        location_lat: result.location_lat,
        location_lng: result.location_lng,
        location_pin_source: result.location_pin_source,
        secondary_leads: current.secondary_leads ?? [],
        responders: mergeAssignmentIds(current.responders, result.assignmentIds),
      }
      const nextDraft: EventFormDraft = {
        ...latest,
        id: result.eventId,
        status: result.status,
        location_lat:
          latest.location_lat ??
          (latest.location === current.location ? result.location_lat : null),
        location_lng:
          latest.location_lng ??
          (latest.location === current.location ? result.location_lng : null),
        location_pin_source:
          latest.location_pin_source ??
          (latest.location === current.location ? result.location_pin_source : null),
        secondary_leads: latest.secondary_leads ?? [],
        responders: mergeAssignmentIds(latest.responders, result.assignmentIds),
      }

      const savedSnapshot = eventDraftBaselineSnapshot(savedWithIds)
      baselineRef.current = savedSnapshot
      setBaseline(savedSnapshot)

      draftRef.current = nextDraft
      setDraft(nextDraft)
      if (!current.id) skipReloadForId.current = result.eventId
      onEventId?.(result.eventId)
      onPersisted?.(result.eventId)

      const stillDirty = eventDraftBaselineSnapshot(nextDraft) !== savedSnapshot
      if (stillDirty) {
        // The row exists, but this snapshot is behind the form. Do not say
        // "saved" or drop the local copy until the follow-up write matches.
        setSavePulse('saving')
        const followUp = { ...options, overnightOk: true, duringSelfAssign: false }
        queueMicrotask(() => {
          void persistLatest(followUp)
        })
        return true
      }

      const nextSnapshot = eventDraftBaselineSnapshot(nextDraft)
      baselineRef.current = nextSnapshot
      setBaseline(nextSnapshot)
      clearEventFormStash(user.id, result.eventId)
      markSavedPulse()

      if (options?.navigate) {
        finishAfterSave(result.eventId, options)
      }
      return true
    }

    const queued = saveChain.current.then(run, run)
    saveChain.current = queued.then(
      () => undefined,
      () => undefined,
    )
    return queued
  }

  function lastSavedEventDate(baselineJson: string, fallback: string): string {
    if (!baselineJson) return fallback
    try {
      const parsed = JSON.parse(baselineJson) as { event_date?: string }
      return parsed.event_date || fallback
    } catch {
      return fallback
    }
  }

  function proceedJointSave() {
    const current = draftRef.current
    if (!current || !jointPrompt) return
    jointConfirmedKey.current = jointConfirmKey(current.event_date, current.police_event_id)
    const options = jointPrompt.options
    setJointPrompt(null)
    void persistLatest(options)
  }

  function revertNotifyPrompt() {
    const issues = notifyPrompt?.issues ?? []
    if (issues.some((issue) => issue.id === 'future_date')) {
      const previous = lastSavedEventDate(baselineRef.current, initialDateRef.current)
      updateDraft({ event_date: previous })
    }
    setNotifyPrompt(null)
  }

  function updateDraft(patch: Partial<EventFormDraft>) {
    setDraft((current) => {
      if (!current) return current
      const next = { ...current, ...patch }
      draftRef.current = next
      return next
    })
    if (errors.form) setErrors((current) => ({ ...current, form: undefined }))
  }

  // On: issue a fresh unit ID. Off: back to a police number; the unit ID is
  // retired, so turning it on again issues a new one.
  async function toggleUnitEvent(on: boolean) {
    setErrors((current) => ({ ...current, police_event_id: undefined }))
    if (!on) {
      updateDraft({ police_event_id: '' })
      queueMicrotask(() => void persistLatest())
      return
    }
    setIssuingUnitId(true)
    try {
      const code = await issueUnitEventId()
      updateDraft({ police_event_id: code })
      queueMicrotask(() => void persistLatest())
    } catch {
      show(UNIT_EVENT_ISSUE_ERROR, 'alert')
    } finally {
      setIssuingUnitId(false)
    }
  }

  function updateResponder(key: string, patch: Partial<ResponderDraft>) {
    setDraft((current) => {
      if (!current) return current
      const next = {
        ...current,
        responders: current.responders.map((row) => (row.key === key ? { ...row, ...patch } : row)),
      }
      draftRef.current = next
      return next
    })
  }

  function updateCallsign(patch: { prefix?: string; number?: string }) {
    setDraft((current) => {
      if (!current) return current
      const prefix = patch.prefix ?? current.patrol_callsign_prefix
      const number = patch.number ?? current.patrol_callsign_number
      const next = {
        ...current,
        patrol_callsign_prefix: prefix,
        patrol_callsign_number: number,
        patrol_callsign: formatPatrolCallsign(prefix, number),
      }
      draftRef.current = next
      return next
    })
    if (errors.patrol_callsign_number) {
      setErrors((current) => ({ ...current, patrol_callsign_number: undefined }))
    }
  }

  function bumpTreated(responderKey: string, kindId: string, delta: number) {
    const kinds = lookupsRef.current?.vehicleKinds
    if (!kinds) return
    setDraft((current) => {
      if (!current || current.is_cancelled) return current
      const next = {
        ...current,
        responders: current.responders.map((row) => {
          if (row.key !== responderKey) return row
          const treated = kinds.map((item) => {
            const prev =
              row.treated.find((entry) => entry.vehicle_kind_id === item.id)?.quantity ?? 0
            const quantity =
              item.id === kindId ? Math.min(99, Math.max(0, prev + delta)) : prev
            return { vehicle_kind_id: item.id, quantity }
          })
          return { ...row, treated }
        }),
      }
      draftRef.current = next
      return next
    })
    queueMicrotask(() => void persistLatest())
  }

  function openAssigner() {
    setPickerOpen(true)
    queueMicrotask(() => {
      assignSearchRef.current?.focus()
      if (variant === 'cockpit') {
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        assignSectionRef.current?.scrollIntoView({
          block: 'start',
          behavior: reduceMotion ? 'auto' : 'smooth',
        })
      }
    })
  }

  function assignResponder(person: AssignableUser) {
    if (!lookups || !draft) return
    if (isLeadBlockedInPicker(person.id)) return
    // סוג אירוע and מספר אירוע can come after the כונן. A date is what the row needs.
    if (!canAssignResponder(draft)) {
      const dateError = 'יש לבחור תאריך.'
      setErrors((current) => ({ ...current, event_date: dateError }))
      setSavePulse('error')
      show(eventCreateBlockedMessage({ event_date: dateError }), 'alert')
      return
    }
    if (person.id === user?.id && selfAssignMode !== 'none') {
      if (eventIsShiftBorn) {
        show(SHIFT_EVENT_SELF_ASSIGN_MESSAGE, 'alert')
        return
      }
      setSelfAssignPromptOpen(true)
      return
    }
    const treated = lookups.vehicleKinds.map((kind) => ({
      vehicle_kind_id: kind.id,
      quantity: 0,
    }))
    const next: EventFormDraft = {
      ...draft,
      responders: [
        ...draft.responders,
        {
          key: `new-${person.id}-${Date.now()}`,
          responder_id: person.id,
          full_name: person.full_name,
          callsign: person.callsign,
          start_time: '',
          end_time: '',
          total_km: '',
          emergency_means: NEW_RESPONDER_EMERGENCY_MEANS,
          treated,
          status: 'pending',
          hasOwnedData: false,
          expanded: true,
          hasVehicle: person.hasVehicle,
        },
      ],
    }
    draftRef.current = next
    setDraft(next)
    setPickerQuery('')
    setPickerOpen(false)
    if (phoneLayout) setSheetResponderKey(next.responders[next.responders.length - 1]?.key ?? null)
    void persistLatest({ allowPartial: true, revealErrors: true }).then((ok) => {
      if (!ok) return
      if (
        !eventReleasedToResponders({
          origin: 'manual',
          policeEventId: next.police_event_id,
          patrolCallsignNumber: next.patrol_callsign_number,
          patrolCallsignPrefix: next.patrol_callsign_prefix,
          patrolCallsign: next.patrol_callsign,
          roadId: next.road_id,
          hasEventType: Boolean(next.event_type_id.trim()),
        })
      ) {
        show(RESPONDER_ADDED_HELD_TOAST, 'done')
        return
      }
      show('המתנדב נוסף לאירוע', 'done')
    })
  }

  function markViewerAsAssignedLocally() {
    const blocked = isAssignedVolunteerEventEditBlocked({
      viewerId: user?.id,
      responderIds: [user?.id],
      roles,
    })
    assignedVolunteerBlockedRef.current = blocked
    setAssignedVolunteerBlocked(blocked)
  }

  function ackForeignEdit() {
    foreignEditAckedRef.current = true
    setForeignEditAcked(true)
  }

  async function reloadEventAfterSelfAssign(savedEventId: string): Promise<EventFormDraft | null> {
    const reloaded = await fetchEventForEdit(savedEventId)
    if (!reloaded || !user) return null
    const savedLeadId = reloaded.shift_lead_id?.trim() ?? ''
    savedForeignLeadIdRef.current = savedLeadId
    setSavedForeignLeadId(savedLeadId)
    const blocked = isAssignedVolunteerEventEditBlocked({
      viewerId: user.id,
      responderIds: reloaded.responders.map((row) => row.responder_id),
      secondaryLeadIds: reloaded.secondary_leads.map((row) => row.user_id),
      roles,
    })
    assignedVolunteerBlockedRef.current = blocked
    setAssignedVolunteerBlocked(blocked)
    clearEventFormStash(user.id, savedEventId)
    const cleanDraft = stripStoredTimeBaseline(reloaded)
    const snapshot = eventServerBaselineSnapshot(cleanDraft)
    draftRef.current = cleanDraft
    baselineRef.current = snapshot
    setBaseline(snapshot)
    setDraft(cleanDraft)
    setLoadState(blocked && variant !== 'cockpit' ? 'assigned_blocked' : 'ready')
    return cleanDraft
  }

  async function startTrackingForSelfAssignedViewer(reloaded: EventFormDraft) {
    const assignmentId = reloaded.responders.find((row) => row.responder_id === user?.id)
      ?.assignmentId
    if (!assignmentId) return
    const started = await startResponderTracking([assignmentId])
    if (!started.ok) show('שליחת מעקב המיקום נכשלה. האירוע נשמר.', 'alert')
  }

  async function saveBeforeSelfAssign(): Promise<string | null> {
    const saved = await persistLatest({
      allowPartial: true,
      revealErrors: true,
      overnightOk: true,
      futureDateOk: true,
      duringSelfAssign: true,
    })
    await saveChain.current
    const savedEventId = draftRef.current?.id
    if (saved && savedEventId) return savedEventId
    show(SELF_ASSIGN_NOT_SAVED_MESSAGE, 'alert')
    return null
  }

  async function confirmLeadSelfAssign(newMainId: string | null) {
    selfAssignHoldsSavesRef.current = true
    setSelfAssignBusy(true)
    try {
      const savedEventId = await saveBeforeSelfAssign()
      if (!savedEventId) return
      const result = await runLeadSelfAssign(savedEventId, newMainId)
      if (!result.ok) {
        show(result.error, 'alert')
        return
      }
      const reloaded = await reloadEventAfterSelfAssign(savedEventId)
      if (!reloaded) {
        markViewerAsAssignedLocally()
        show(SELF_ASSIGN_RELOAD_FAILED_MESSAGE, 'alert')
        return
      }
      ackForeignEdit()
      onPersisted?.(savedEventId)
      await startTrackingForSelfAssignedViewer(reloaded)
      show('נרשמת ככונן באירוע', 'done')
    } finally {
      selfAssignHoldsSavesRef.current = false
      setSelfAssignBusy(false)
      setSelfAssignPromptOpen(false)
    }
  }

  function requestRemove(responder: ResponderDraft) {
    if (eventResponderHasFilledFields(responder)) {
      setRemoveTarget(responder)
      return
    }
    removeResponder(responder.key)
  }

  function removeResponder(key: string) {
    if (sheetResponderKey === key) setSheetResponderKey(null)
    setDraft((current) => {
      if (!current) return current
      const next = {
        ...current,
        responders: current.responders.filter((row) => row.key !== key),
      }
      draftRef.current = next
      queueMicrotask(() => void persistLatest())
      return next
    })
    setRemoveTarget(null)
  }

  async function persistExplicit() {
    if (!draft || !user || !lookups) return
    setSaving(true)
    setErrors({})
    await persistLatest({ navigate: true, revealErrors: true })
    setSaving(false)
  }

  const foreignPromptLeadId = shiftLeadIdForForeignEdit({
    viewerId: userId,
    savedShiftLeadId: savedForeignLeadId,
  })
  const foreignEditPending =
    !cockpitPreviewing &&
    !assignedVolunteerBlocked &&
    isForeignShiftLeadEvent({
      viewerId: userId,
      shiftLeadId: foreignPromptLeadId,
    }) &&
    !foreignEditAcked

  const dialogOpen =
    leaveConfirm ||
    removeTarget !== null ||
    notifyPrompt !== null ||
    jointPrompt !== null ||
    pickerOpen ||
    sheetResponderKey !== null ||
    foreignEditPending ||
    assignedEditDialog ||
    selfAssignPromptOpen

  useRevealFirstError(submitAttempt)

  useDesktopFormSubmit(() => void persistExplicit(), {
    enabled:
      variant !== 'cockpit' &&
      loadState === 'ready' &&
      Boolean(draft) &&
      !saving &&
      !dialogOpen,
  })

  useEffect(() => {
    if (!draft || loadState !== 'ready') return
    if (cockpitPreviewing || foreignEditPending || selfAssignBusy) return
    if (eventDraftBaselineSnapshot(draft) === baseline) return
    const timer = window.setTimeout(() => {
      void persistLatest()
    }, COCKPIT_AUTOSAVE_MS)
    return () => window.clearTimeout(timer)
  }, [draft, baseline, loadState, cockpitPreviewing, foreignEditPending, selfAssignBusy])

  useEffect(() => {
    if (!user || !draft || loadState !== 'ready' || variant === 'cockpit') return

    const flush = () => {
      const current = draftRef.current
      if (!current) return
      if (
        isAbandonedEmptyEventDraft(current, initialDateRef.current, user?.id) ||
        eventDraftBaselineSnapshot(current) === baselineRef.current
      ) {
        clearEventFormStash(user.id, current.id)
        return
      }
      stashEventFormDraft(user.id, current, Date.now())
    }
    stashLatest.current = flush
    if (stashTimer.current) window.clearTimeout(stashTimer.current)

    stashTimer.current = window.setTimeout(flush, EVENT_FORM_STASH_DEBOUNCE_MS)
    return () => {
      if (stashTimer.current) window.clearTimeout(stashTimer.current)
    }
  }, [draft, loadState, user, variant])

  const pinDropNonceRef = useRef<number | null>(null)
  useEffect(() => {
    if (!locationPinDrop || !user || !draft) return
    if (cockpitPreviewing || foreignEditPending) return
    if (locationPinDrop.eventId !== (draft.id ?? eventId)) return
    if (pinDropNonceRef.current === locationPinDrop.nonce) return
    pinDropNonceRef.current = locationPinDrop.nonce
    updateDraft(
      applyLeadMapPin(
        {
          location: draft.location,
          location_place_id: draft.location_place_id,
          location_lat: draft.location_lat,
          location_lng: draft.location_lng,
          location_pin_source: draft.location_pin_source,
          location_pinned_at: draft.location_pinned_at,
          location_pinned_by: draft.location_pinned_by,
        },
        {
          lat: locationPinDrop.lat,
          lng: locationPinDrop.lng,
          userId: user.id,
          at: new Date().toISOString(),
        },
      ),
    )
    queueMicrotask(() => void persistLatest())
  }, [locationPinDrop, user, draft, cockpitPreviewing, foreignEditPending])

  useEffect(() => {
    registerAbandonedEmptyEventHandler(
      () => discardIfAbandonedEmpty(),
      () => {
        const current = draftRef.current
        return Boolean(
          current &&
            !hasEnrichmentsRef.current &&
            isAbandonedEmptyEventDraft(current, initialDateRef.current, user?.id),
        )
      },
    )
    return () => registerAbandonedEmptyEventHandler(null)
  }, [])

  useEffect(() => {
    return () => {
      const current = draftRef.current
      if (
        current &&
        !isAbandonedEmptyEventDraft(current, initialDateRef.current, user?.id)
      ) {
        void persistLatest()
      }
    }
  }, [])

  async function leaveForm() {
    if (await discardIfAbandonedEmpty()) {
      onCancel({ discarded: true })
      return
    }
    if (dirty) {
      await persistLatest()
    }
    onCancel()
  }

  function requestCancel() {
    if (dirty && savePulse === 'error') {
      setLeaveConfirm(true)
      return
    }
    void leaveForm()
  }

  useEffect(() => {
    function onHidden() {
      if (document.visibilityState !== 'hidden') return
      stashLatest.current?.()
      const current = draftRef.current
      if (current && isAbandonedEmptyEventDraft(current, initialDateRef.current, user?.id)) return
      void persistLatest()
    }
    function onPageHide(event: PageTransitionEvent) {
      stashLatest.current?.()
      const current = draftRef.current
      if (current && isAbandonedEmptyEventDraft(current, initialDateRef.current, user?.id)) {
        // Reload / tab close with the cockpit's untouched new event open: drop it.
        const discardId = cockpitPageHideDiscardId({
          variant,
          persisted: event.persisted,
          previewing: cockpitPreviewingRef.current,
          draft: current,
          initialEventDate: initialDateRef.current,
          viewerId: user?.id,
          // There is no time left to ask the server, so "not known yet" keeps the event.
          hasEnrichments: hasEnrichmentsRef.current !== false,
        })
        if (discardId && deleteEventOnUnload(discardId, accessTokenRef.current)) {
          rememberDiscardedEventId(discardId)
        }
        return
      }
      void persistLatest()
    }
    document.addEventListener('visibilitychange', onHidden)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      document.removeEventListener('visibilitychange', onHidden)
      window.removeEventListener('pagehide', onPageHide)
      if (savedTimer.current) window.clearTimeout(savedTimer.current)
    }
  }, [user, variant])

  useEffect(() => {
    if (!pickerOpen) return

    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (assignSectionRef.current?.contains(target)) return
      setPickerOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setPickerOpen(false)
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [pickerOpen])

  if (!canManage || loadState === 'denied') {
    return (
      <EmptyState
        icon={<UserRound size={40} strokeWidth={1.75} />}
        title="אין לך הרשאה לפעולה זו."
        action={
          <Button variant="secondary" onClick={() => onCancel()}>
            חזרה
          </Button>
        }
      />
    )
  }

  if (loadState === 'assigned_blocked') {
    return (
      <EmptyState
        icon={<UserRound size={40} strokeWidth={1.75} />}
        title={ASSIGNED_VOLUNTEER_EVENT_EDIT_ERROR}
        action={
          <Button variant="secondary" onClick={() => onCancel()}>
            חזרה
          </Button>
        }
      />
    )
  }

  const deleteDialog = (
    <AlertDialog
      open={confirmDelete}
      status="danger"
      title={eventDeleteConfirmTitle(draft?.police_event_id)}
      busy={saving}
      onClose={() => !saving && setConfirmDelete(false)}
      footer={
        <>
          <Button
            variant="destructive"
            loading={saving}
            loadingLabel="מוחק…"
            onClick={() => void confirmDeleteEvent()}
          >
            מחיקה
          </Button>
          <Button variant="secondary" onClick={() => setConfirmDelete(false)} disabled={saving}>
            ביטול
          </Button>
        </>
      }
    >
      {eventDeleteConfirmBody(draft?.responders.length ?? 0)}
    </AlertDialog>
  )

  if (loadState === 'age_locked') {
    const stored = draft ? parseStoredDraft(baseline, draft) : null
    const mayDelete = canViewerDeleteEvent({
      roles,
      userId: user?.id,
      shiftLeadId: draft?.shift_lead_id,
    })
    return (
      <div
        className={[
          'event-form',
          variant === 'page' ? 'event-form--standalone' : '',
          phoneLayout ? 'event-form--phone' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <div className={variant === 'cockpit' ? 'event-form__lock stack-4' : 'event-form__frame stack-4'}>
          <EmptyState
            icon={<UserRound size={40} strokeWidth={1.75} />}
            title={EVENT_EDIT_LOCKED_TOOLTIP}
            action={
              <Button variant="secondary" onClick={() => onCancel()}>
                חזרה
              </Button>
            }
          />
          {mayDelete ? (
            <Button variant="destructive" onClick={() => setConfirmDelete(true)}>
              מחיקה
            </Button>
          ) : null}
          {draft && stored ? (
            <LockedEventKmFields
              draft={draft}
              stored={stored}
              saving={saving}
              onChangeKm={(key, total_km) => updateResponder(key, { total_km })}
              onSave={() => void persistLockedKm()}
            />
          ) : null}
        </div>
        {deleteDialog}
      </div>
    )
  }

  if (loadState === 'loading' || !draft || !lookups) {
    return <EventListSkeleton count={4} />
  }

  const displayStatus = deriveEventStatus(draft)
  const isEdit = Boolean(draft.id)
  const mayDeleteEvent =
    !isEdit || canViewerDeleteEvent({ roles, userId: user?.id, shiftLeadId: draft.shift_lead_id })
  const sheetResponder =
    sheetResponderKey == null
      ? null
      : (draft.responders.find((row) => row.key === sheetResponderKey) ?? null)
  const title = isEdit
    ? draft.police_event_id
      ? cockpitPreviewing
        ? `אירוע ${draft.police_event_id}`
        : `אירוע ${draft.police_event_id} — עריכה`
      : cockpitPreviewing
        ? 'אירוע'
        : 'עריכת אירוע'
    : 'אירוע חדש'

  const placesLocation = needsPlacesLocation(
    lookups.districts,
    draft.district_id,
    lookups.roads,
    draft.road_id,
  )
  const selectedRoadName =
    lookups.roads.find((row) => row.id === draft.road_id)?.name ?? null
  const minimumErrors = validateEventMinimum(draft, lookups.districts, lookups.roads)
  const needsMinimum = Object.keys(minimumErrors).length > 0
  const identityDraftWarning =
    variant === 'cockpit' ? cockpitIdentityDraftWarning(draft) : null
  const heldForMinimum = needsMinimum && !draft.id && variant !== 'cockpit'
  const saveHint =
    cockpitPreviewing
      ? ''
      : savePulse === 'error'
        ? variant === 'cockpit'
          ? 'השמירה נכשלה — נסו שוב'
          : needsMinimum
            ? eventMinimumHint(minimumErrors, false)
            : 'השמירה נכשלה — נסו שוב'
        : heldForMinimum
          ? eventMinimumHint(minimumErrors, true)
          : savePulse === 'saving' || dirty
            ? 'שומר…'
            : savePulse === 'saved'
              ? 'נשמר'
              : displayStatus === 'draft'
                ? 'נשמר כאירוע בהזנה עד שישובץ מתנדב.'
                : 'השינויים נשמרים אוטומטית.'

  return (
    <div
      className={[
        'event-form',
        variant === 'page' ? 'event-form--standalone' : '',
        phoneLayout ? 'event-form--phone' : '',
        phoneLayout && placesLocation ? 'event-form--places' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className={variant === 'cockpit' ? 'event-form__lock' : 'event-form__frame'}>
      <div
        className="event-form__panel"
        data-theme="field"
        data-readonly={cockpitPreviewing || undefined}
        inert={cockpitPreviewing || foreignEditPending || undefined}
      >
        <header className="event-form__head">
          {variant === 'cockpit' ? null : (
          <button type="button" className="event-form__back" onClick={requestCancel}>
            <ChevronRight size={20} strokeWidth={1.75} aria-hidden="true" />
            <span>חזרה</span>
          </button>
          )}

            <div className="event-form__title-row">
            <div className="event-form__title-block">
              <div className="event-form__title-line">
                <h1 className="t-title">{title}</h1>
                {!phoneLayout || isEdit ? (
                <div
                  className={[
                    'event-form__cancelled',
                    draft.is_cancelled ? 'event-form__cancelled--on' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <Checkbox
                    id="event-is-cancelled"
                    label="בוטל"
                    checked={draft.is_cancelled}
                    disabled={draft.is_cancelled && !canClearCancelled}
                    onChange={(checked) => {
                      const result = applyCancelledChange({
                        next: checked,
                        current: draft.is_cancelled,
                        treatedTotal: totalTreatedQuantity(draft.responders),
                        canClearCancelled,
                      })
                      if (!result.ok) {
                        setErrors((current) => ({ ...current, form: result.error }))
                        show(result.error, 'alert')
                        return
                      }
                      setErrors((current) => ({ ...current, form: undefined }))
                      updateDraft({ is_cancelled: result.is_cancelled })
                      queueMicrotask(() => void persistLatest())
                    }}
                  />
                </div>
                ) : null}
              </div>
              {identityDraftWarning ? (
              <p className="t-caption field__hint--error" role="status">
                {identityDraftWarning}
              </p>
              ) : null}
              {cockpitPreviewing && !errors.form ? null : (
              <p
                className={[
                  't-caption',
                  savePulse === 'error' || errors.form ? 'field__hint--error' : 'text-muted',
                ].join(' ')}
                aria-live="polite"
              >
                {errors.form
                  ? errors.form
                  : draft.is_cancelled && !canClearCancelled
                    ? CANCELLED_CLEAR_ADMIN_ONLY
                    : saveHint}
              </p>
              )}
            </div>
            <div className="event-form__stamps">
              <StampChip {...viewerStamp(displayStatus, null)} />
            </div>
          </div>
        </header>

        <div className="event-form__sections">
          <section className="form-section">
            <h2 className="form-section__heading">{EVENT_FORM_LEADS_SECTION}</h2>
            <div className="form-section__fields">
              <EventShiftLeadsFields
                roles={roles}
                viewerId={user?.id}
                eventExists={Boolean(draft.id)}
                shiftLeadId={draft.shift_lead_id}
                shiftLead={draft.shift_lead}
                secondaryLeads={draft.secondary_leads ?? []}
                responderIds={draft.responders.map((row) => row.responder_id)}
                shiftLeadUsers={shiftLeadUsers}
                shiftBorn={eventIsShiftBorn}
                secondaryAddButton={phoneLayout}
                onChange={(next) => {
                  updateDraft(next)
                  queueMicrotask(() => void persistLatest())
                }}
              />
            </div>
          </section>

          <section className="form-section">
            <h2 className="form-section__heading">פרטי האירוע</h2>
            <div className="form-section__fields">
              <div className="event-form__grid event-form__identity">
                <div className="event-form__f-type-id">
                  <div className="event-type-id">
                    <div
                      className={
                        canManage &&
                        (canIssueUnitEventId || isUnitEventId(draft.police_event_id))
                          ? 'event-type-id__fields event-type-id__fields--unit-toggle'
                          : 'event-type-id__fields'
                      }
                    >
                      <div className="event-form__f-type">
                        <FieldNote field="event_type_id" />
                        <SelectField
                          label="סוג אירוע"
                          required
                          value={draft.event_type_id}
                          error={errors.event_type_id}
                          options={lookups.eventTypes.map((row) => ({
                            value: row.id,
                            label: row.name,
                          }))}
                          onChange={(event) => {
                            const nextId = event.target.value
                            updateDraft({
                              event_type_id: nextId,
                              ...(isOtherEventTypeId(nextId, lookups.eventTypes)
                                ? {}
                                : { event_type_detail: '' }),
                            })
                            setErrors((current) => ({ ...current, event_type_id: undefined }))
                            queueMicrotask(() => void persistLatest())
                          }}
                        />
                        {isOtherEventTypeId(draft.event_type_id, lookups.eventTypes) ? (
                          <>
                            <FieldNote field="event_type_detail" />
                            <TextField
                              label="פירוט"
                              value={draft.event_type_detail}
                              maxLength={EVENT_TYPE_DETAIL_MAX_LENGTH}
                              onChange={(event) =>
                                updateDraft({ event_type_detail: event.target.value })
                              }
                              onBlur={() => void persistLatest()}
                            />
                          </>
                        ) : null}
                      </div>

                      <div className="event-form__f-police">
                        <FieldNote field="police_event_id" />
                        {(() => {
                          const unitToggle =
                            canManage &&
                            (isUnitEventId(draft.police_event_id) ||
                              (canIssueUnitEventId && !draft.police_event_id.trim())) ? (
                              <div className="unit-event">
                                <label className="unit-event__label" htmlFor="unit-event-switch">
                                  {UNIT_EVENT_BUTTON_LABEL}
                                </label>
                                <HoverTip text={UNIT_EVENT_TIP} mode="always" className="unit-event__tip">
                                  <Info size={14} strokeWidth={1.75} aria-label="מה זה אירוע יחידתי" />
                                </HoverTip>
                                <button
                                  id="unit-event-switch"
                                  type="button"
                                  role="switch"
                                  className="unit-event__switch"
                                  aria-checked={isUnitEventId(draft.police_event_id)}
                                  aria-busy={issuingUnitId || undefined}
                                  disabled={issuingUnitId}
                                  onClick={() =>
                                    void toggleUnitEvent(!isUnitEventId(draft.police_event_id))
                                  }
                                >
                                  <span className="unit-event__thumb" />
                                </button>
                              </div>
                            ) : undefined
                          return isUnitEventId(draft.police_event_id) ? (
                            <TextField
                              label={UNIT_EVENT_ID_LABEL}
                              labelAccessory={unitToggle}
                              type="text"
                              isolate
                              readOnly
                              numeric
                              value={draft.police_event_id}
                              error={errors.police_event_id}
                            />
                          ) : (
                            <TextField
                              label="מספר אירוע"
                              labelAccessory={unitToggle}
                              type="text"
                              numeric
                              isolate
                              inputMode="numeric"
                              autoComplete="off"
                              pattern="[0-9]*"
                              maxLength={POLICE_EVENT_ID_MAX_LENGTH}
                              value={draft.police_event_id}
                              error={errors.police_event_id}
                              onChange={(event) => {
                                updateDraft({
                                  police_event_id: policeEventIdForInput(event.target.value),
                                })
                                setErrors((current) => ({ ...current, police_event_id: undefined }))
                              }}
                              onBlur={() => void persistLatest()}
                            />
                          )
                        })()}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="event-form__f-callsign">
                  <div className="event-callsign">
                    <FieldNote field="patrol_callsign" />
                    <div className="event-callsign__fields">
                      <div className="event-form__f-ok-prefix">
                        <FieldNote field="patrol_callsign_prefix" />
                        <TextField
                          label={PATROL_CALLSIGN_PREFIX_LABEL}
                          maxLength={PATROL_CALLSIGN_PREFIX_MAX_LENGTH}
                          value={draft.patrol_callsign_prefix}
                          onChange={(event) =>
                            updateCallsign({
                              prefix: patrolCallsignPrefixForInput(event.target.value),
                            })
                          }
                          onBlur={() => void persistLatest()}
                        />
                      </div>

                      <div className="event-form__f-ok-number">
                        <FieldNote field="patrol_callsign_number" />
                        <TextField
                          label={PATROL_CALLSIGN_NUMBER_LABEL}
                          numeric
                          isolate
                          inputMode="numeric"
                          autoComplete="off"
                          pattern="[0-9]*"
                          maxLength={PATROL_CALLSIGN_NUMBER_MAX_LENGTH}
                          value={draft.patrol_callsign_number}
                          error={errors.patrol_callsign_number}
                          required={variant !== 'cockpit'}
                          onChange={(event) =>
                            updateCallsign({
                              number: patrolCallsignNumberForInput(event.target.value),
                            })
                          }
                          onBlur={() => void persistLatest()}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="event-form__f-times-note">
                  <FieldNote field="event_times" />
                </div>

                <div className="event-form__f-date">
                  <FieldNote field="event_date" />
                  <DateField
                    label="תאריך"
                    required
                    value={draft.event_date}
                    error={errors.event_date}
                    onChange={(eventDate) => {
                      updateDraft({ event_date: eventDate })
                      setErrors((current) => ({ ...current, event_date: undefined }))
                    }}
                    onBlur={() => void persistLatest()}
                  />
                </div>

                <div className="event-form__f-times">
                  <EventTimes
                    startTime={draft.start_time}
                    endTime={draft.end_time}
                    onChangeStart={(start_time) => {
                      overnightConfirmed.current.delete('event')
                      updateDraft({ start_time })
                    }}
                    onChangeEnd={(end_time) => {
                      overnightConfirmed.current.delete('event')
                      updateDraft({ end_time })
                    }}
                    onPersist={() => void persistLatest()}
                  />
                </div>

                <div className="event-form__f-district-place">
                  <div className="event-district-place">
                      <div className="event-form__f-district">
                        <FieldNote field="district_id" />
                        <SelectField
                          label="שלוחה"
                          value={draft.district_id}
                          error={errors.district_id}
                          options={lookups.districts.map((row) => ({
                            value: row.id,
                            label: row.name,
                          }))}
                          onChange={(event) => {
                            const nextId = event.target.value
                            const previousCode = districtCodeById(
                              lookups.districts,
                              draft.district_id,
                            )
                            const nextCode = districtCodeById(lookups.districts, nextId)
                            const locationFields = applyDistrictChangeLocation(
                              previousCode,
                              nextCode,
                              {
                                location: draft.location,
                                location_place_id: draft.location_place_id,
                                location_lat: draft.location_lat,
                                location_lng: draft.location_lng,
                              },
                            )
                            const nextRoadId = applyDistrictChangeRoad(
                              previousCode,
                              nextCode,
                              draft.road_id,
                              lookups.roads,
                            )
                            updateDraft({
                              district_id: nextId,
                              road_id: nextRoadId,
                              ...locationFields,
                              ...(districtNeedsStation(lookups.districts, nextId)
                                ? {}
                                : { station: '' }),
                              ...(shouldClearLocationOnDistrictChange(previousCode, nextCode)
                                ? emptyLocationPinMeta()
                                : {}),
                            })
                            setErrors((current) => ({
                              ...current,
                              location: undefined,
                              road_id: nextRoadId ? undefined : current.road_id,
                            }))
                            queueMicrotask(() => void persistLatest())
                          }}
                        />
                        {districtNeedsStation(lookups.districts, draft.district_id) ? (
                          <>
                            <FieldNote field="station" />
                            <TextField
                              label="תחנה"
                              value={draft.station}
                              maxLength={STATION_MAX_LENGTH}
                              onChange={(event) => updateDraft({ station: event.target.value })}
                              onBlur={() => void persistLatest()}
                            />
                          </>
                        ) : null}
                      </div>

                      <div className="event-form__f-road">
                        <FieldNote field="road_id" />
                        <SelectField
                          label="כביש"
                          required
                          searchable
                          searchPlaceholder="חיפוש כביש"
                          value={draft.road_id}
                          error={errors.road_id}
                          options={lookups.roads.map((row) => ({
                            value: row.id,
                            label: row.name,
                          }))}
                          onChange={(event) => {
                            updateDraft({
                              road_id: event.target.value,
                              ...(variant === 'cockpit' &&
                              !locationPinIsLocked(draft.location_pin_source)
                                ? {
                                    location_place_id: null,
                                    location_lat: null,
                                    location_lng: null,
                                    ...emptyLocationPinMeta(),
                                  }
                                : {}),
                            })
                            setErrors((current) => ({ ...current, road_id: undefined }))
                            queueMicrotask(() => void persistLatest())
                          }}
                        />
                      </div>

                      <FieldNote field="location" />

                      <div
                        className={
                          placesLocation ? 'event-form__f-places' : 'event-form__f-location'
                        }
                      >
                        <LocationPlacesField
                          required={placesLocation}
                          allowJunctions
                          error={errors.location}
                          placeholder=""
                          roadName={selectedRoadName}
                          value={{
                            location: draft.location,
                            location_place_id: draft.location_place_id,
                            location_lat: draft.location_lat,
                            location_lng: draft.location_lng,
                          }}
                          onChange={(next) => {
                            updateDraft(
                              applyLocationFieldChange(
                                {
                                  location: draft.location,
                                  location_place_id: draft.location_place_id,
                                  location_lat: draft.location_lat,
                                  location_lng: draft.location_lng,
                                  location_pin_source: draft.location_pin_source,
                                  location_pinned_at: draft.location_pinned_at,
                                  location_pinned_by: draft.location_pinned_by,
                                },
                                next,
                              ),
                            )
                            setErrors((current) => ({ ...current, location: undefined }))
                          }}
                          onJunctionCommit={(junction) => {
                            const nextRoadId = roadIdAfterJunctionSelection(
                              draft.road_id,
                              junction.roads,
                              lookups.roads,
                            )
                            if (!nextRoadId || nextRoadId === draft.road_id) return
                            updateDraft({ road_id: nextRoadId })
                            setErrors((current) => ({ ...current, road_id: undefined }))
                            queueMicrotask(() => void persistLatest())
                          }}
                          onBlurCommit={() => void persistLatest()}
                          onAutocompleteUnavailable={() =>
                            show(
                              'השלמת מיקום מגוגל אינה זמינה כרגע. אפשר להזין מיקום ידנית.',
                              'alert',
                            )
                          }
                        />
                      </div>
                  </div>
                </div>
              </div>

              <FieldNote field="notes" />
              <TextAreaField
                label="הערות"
                value={draft.notes}
                onChange={(event) => updateDraft({ notes: event.target.value })}
                onBlur={() => void persistLatest()}
              />
            </div>
          </section>

          <section className="form-section">
            <h2 className="form-section__heading">מתנדבים</h2>
            <div className="form-section__fields">
              <div className="responder-assign" ref={assignSectionRef}>
                <div className="responder-assign__toolbar">
                  <p className="t-label text-secondary">
                    {draft.responders.length === 0
                      ? 'טרם הוקצו מתנדבים · אירוע בהזנה'
                      : draft.responders.length === 1
                        ? 'מתנדב אחד משובץ'
                        : `${draft.responders.length} מתנדבים משובצים`}
                  </p>
                  <Button
                    variant="secondary"
                    icon={phoneLayout ? undefined : <Plus size={20} strokeWidth={1.75} />}
                    onClick={() => (pickerOpen ? setPickerOpen(false) : openAssigner())}
                    aria-expanded={pickerOpen}
                  >
                    {pickerOpen ? 'סגירת הקצאה' : 'מתנדבים'}
                  </Button>
                </div>
                {!eventReleasedToResponders({
                  origin: 'manual',
                  policeEventId: draft.police_event_id,
                  patrolCallsignNumber: draft.patrol_callsign_number,
                  patrolCallsignPrefix: draft.patrol_callsign_prefix,
                  patrolCallsign: draft.patrol_callsign,
                  roadId: draft.road_id,
                  hasEventType: Boolean(draft.event_type_id.trim()),
                }) ? (
                  <p className="t-caption text-muted" role="note">
                    {RESPONDERS_HELD_FOR_POLICE_ID_NOTE}
                  </p>
                ) : null}

                {pickerOpen && pickerNeedsVehicle ? (
                  <p className="t-caption text-muted" role="note">
                    {PICKER_NEEDS_VEHICLE_NOTE}
                  </p>
                ) : null}

                {pickerOpen ? (
                  <div className="responder-picker__panel" role="listbox" aria-label="בחירת מתנדבים">
                    <label className="search-field">
                      <Search size={20} strokeWidth={1.75} aria-hidden="true" />
                      <span className="visually-hidden">חיפוש מתנדבים</span>
                      <input
                        ref={assignSearchRef}
                        value={pickerQuery}
                        onChange={(event) => setPickerQuery(event.target.value)}
                        placeholder="חיפוש לפי שם או או״ק"
                      />
                    </label>
                    <ul className="responder-picker__list">
                      {pickerOptions.length === 0 ? (
                        <li className="responder-picker__empty t-caption text-muted">
                          {roster.length === 0
                            ? 'אין משתמשים פעילים להקצאה.'
                            : pickerNeedsVehicle && pickerPool.length === 0
                              ? 'אין מתנדבים עם רכב זמינים להקצאה.'
                              : 'לא נמצאו מתנדבים להקצאה'}
                        </li>
                      ) : (
                        pickerOptions.map((person) => {
                          const selfDisabled = isLeadBlockedInPicker(person.id)
                          return (
                            <li key={person.id}>
                              <button
                                type="button"
                                className={[
                                  'responder-picker__option',
                                  selfDisabled ? 'responder-picker__option--disabled' : '',
                                ]
                                  .filter(Boolean)
                                  .join(' ')}
                                disabled={selfDisabled}
                                aria-disabled={selfDisabled || undefined}
                                onClick={() => assignResponder(person)}
                              >
                                <Avatar name={person.full_name} />
                                <span className="responder-picker__meta">
                                  <span className="t-body-strong">{person.full_name}</span>
                                  <span className="t-caption text-muted">
                                    {selfDisabled ? (
                                      'משובץ/ת כאחמ״ש באירוע'
                                    ) : (
                                      <>
                                        או״ק{' '}
                                        <span className={monoClass(person.callsign)}>
                                          {person.callsign}
                                        </span>
                                      </>
                                    )}
                                  </span>
                                </span>
                                <span className="responder-picker__add t-caption">
                                  {selfDisabled ? 'לא ניתן לשבץ' : 'הוספה'}
                                </span>
                              </button>
                            </li>
                          )
                        })
                      )}
                    </ul>
                  </div>
                ) : null}
              </div>

              {draft.responders.length === 0 ? (
                <div className="assignment-empty">
                  <p className="t-body text-secondary">
                    בלי מתנדב משובץ האירוע נשאר בהזנה ואינו מוצג למתנדבים.
                  </p>
                  {!pickerOpen && !phoneLayout ? (
                    <Button variant="ghost" onClick={openAssigner}>
                      התחלת הקצאה
                    </Button>
                  ) : null}
                </div>
              ) : phoneLayout ? (
                <ul className="assignment-list">
                  {draft.responders.map((responder) => (
                    <li
                      key={responder.key}
                      data-responder-id={responder.responder_id}
                      className="assignment-list__row"
                    >
                      <button
                        type="button"
                        className="assignment-list__open"
                        onClick={() => setSheetResponderKey(responder.key)}
                      >
                        <span className="t-body">{responder.full_name}</span>
                        <span className="t-caption text-muted">
                          או״ק{' '}
                          <span className={monoClass(responder.callsign)}>
                            {responder.callsign}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        className="assignment-list__remove"
                        onClick={() => requestRemove(responder)}
                      >
                        הסרה
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <ul className="stack-3">
                  {draft.responders.map((responder) => {
                    const treatedTotal = responder.treated.reduce((sum, row) => sum + row.quantity, 0)
                    return (
                      <li
                        key={responder.key}
                        data-responder-id={responder.responder_id}
                        className={[
                          'assignment-card',
                          responder.expanded ? 'assignment-card--open' : '',
                        ].join(' ')}
                      >
                        <div className="assignment-card__head">
                          <button
                            type="button"
                            className="assignment-card__toggle"
                            aria-expanded={responder.expanded}
                            onClick={() =>
                              updateResponder(responder.key, { expanded: !responder.expanded })
                            }
                          >
                            <Avatar name={responder.full_name} />
                            <span className="assignment-card__identity">
                              <span className="t-body-strong">{responder.full_name}</span>
                              <span className="t-caption text-muted">
                                או״ק{' '}
                                <span className={monoClass(responder.callsign)}>
                                  {responder.callsign}
                                </span>
                                {!responder.expanded ? (
                                  <>
                                    {' · '}
                                    {responder.hasVehicle
                                      ? responder.total_km.trim()
                                        ? `${responder.total_km.trim()} ק״מ`
                                        : 'ללא ק״מ'
                                      : NO_VEHICLE_KM_PLACEHOLDER}
                                    {' · '}
                                    {treatedTotal > 0
                                      ? `${treatedTotal} רכבים`
                                      : 'ללא רכבים'}
                                    {responder.emergency_means ? ' · אמצעים' : ''}
                                    {draft.bus_lane ? ' · נת״צ' : ''}
                                    {(draft.bus_lane_location ?? '').trim()
                                      ? ` · ${(draft.bus_lane_location ?? '').trim()}`
                                      : ''}
                                  </>
                                ) : null}
                              </span>
                            </span>
                            <ChevronDown
                              size={20}
                              strokeWidth={1.75}
                              className={
                                responder.expanded
                                  ? 'assignment-card__chevron is-rotated'
                                  : 'assignment-card__chevron'
                              }
                              aria-hidden="true"
                            />
                          </button>
                          <IconButton
                            label="הסרת מתנדב"
                            onClick={() => requestRemove(responder)}
                          >
                            <Trash2 size={20} strokeWidth={1.75} />
                          </IconButton>
                        </div>

                        {responder.expanded ? (
                          <div className="assignment-card__body">
                            <ResponderLeadFields
                              responder={responder}
                              vehicleKinds={lookups.vehicleKinds}
                              cancelled={draft.is_cancelled}
                              onChangeKm={(total_km) =>
                                updateResponder(responder.key, { total_km })
                              }
                              onToggleMeans={(emergency_means) => {
                                updateResponder(responder.key, { emergency_means })
                                queueMicrotask(() => void persistLatest())
                              }}
                              busLane={draft.bus_lane}
                              onToggleBusLane={(bus_lane) => {
                                updateDraft({ bus_lane })
                                queueMicrotask(() => void persistLatest())
                              }}
                              busLaneLocation={
                                variant === 'cockpit' ? undefined : (draft.bus_lane_location ?? '')
                              }
                              onChangeBusLaneLocation={
                                variant === 'cockpit'
                                  ? undefined
                                  : (bus_lane_location) =>
                                      updateDraft({ bus_lane_location })
                              }
                              onPersist={() => void persistLatest()}
                              onBumpTreated={(kindId, delta) =>
                                bumpTreated(responder.key, kindId, delta)
                              }
                            />
                          </div>
                        ) : null}
                      </li>
                    )
                  })}
                </ul>
              )}

            </div>
          </section>
        </div>

        {variant === 'cockpit' ? null : (
        <FormStickyFooter>
          <div className="event-form__footer-actions">
            <Button
              block
              loading={saving}
              loadingLabel="שומר…"
              onClick={() => void persistExplicit()}
            >
              שמירה
            </Button>
            {mayDeleteEvent ? (
              <Button
                block
                variant="secondary"
                className="event-form__delete"
                disabled={saving}
                onClick={() => setConfirmDelete(true)}
              >
                מחיקה
              </Button>
            ) : null}
          </div>
        </FormStickyFooter>
        )}
        {deleteDialog}
      </div>
      {cockpitPreviewing ? (
        <button
          type="button"
          className="cockpit-edit-veil"
          onClick={() => {
            if (assignedVolunteerBlocked) {
              setAssignedEditDialog(true)
              return
            }
            onRequestCockpitEdit?.()
          }}
        >
          <span className="cockpit-edit-veil__label t-section">{COCKPIT_CLICK_TO_EDIT}</span>
        </button>
      ) : null}
      </div>
      {variant === 'cockpit' && draft.id ? (
        <div className="event-form__enrichments" data-theme="field">
          <EventEnrichments
            eventId={draft.id}
            refreshEveryMs={COCKPIT_ENRICHMENTS_REFRESH_MS}
            onContentChange={rememberHasEnrichments}
          />
        </div>
      ) : null}

      <LeadSelfAssignDialog
        open={selfAssignPromptOpen}
        mode={selfAssignMode}
        candidates={newMainChoices}
        secondaryIds={secondaryLeadIdList}
        defaultChosenId={defaultNewMainId(draft.secondary_leads ?? [])}
        mainLeadName={draft.shift_lead.full_name}
        busy={selfAssignBusy}
        onConfirm={(newMainId) => void confirmLeadSelfAssign(newMainId)}
        onCancel={() => setSelfAssignPromptOpen(false)}
      />

      <AssignedVolunteerEditBlockedDialog
        open={assignedEditDialog}
        onClose={() => setAssignedEditDialog(false)}
      />

      <AlertDialog
        open={foreignEditPending}
        status="warning"
        title={foreignEventEditTitle(foreignEventEditLeadName(draft.shift_lead))}
        onClose={() => (onDismissForeignEdit ?? onCancel)()}
        footer={
          <>
            <Button
              onClick={() => {
                ackForeignEdit()
              }}
            >
              {FOREIGN_EVENT_EDIT_CONFIRM}
            </Button>
            <Button
              variant="secondary"
              onClick={() => (onDismissForeignEdit ?? onCancel)()}
            >
              {FOREIGN_EVENT_EDIT_CANCEL}
            </Button>
          </>
        }
      >
        <p className="t-body">{FOREIGN_EVENT_EDIT_BODY}</p>
      </AlertDialog>

      <AlertDialog
        open={leaveConfirm}
        status="danger"
        title="יציאה מהטופס"
        onClose={() => setLeaveConfirm(false)}
        footer={
          <>
            <Button
              variant="destructive"
              onClick={() => {
                setLeaveConfirm(false)
                void (async () => {
                  const discarded = await discardIfAbandonedEmpty()
                  onCancel(discarded ? { discarded: true } : undefined)
                })()
              }}
            >
              יציאה בלי שמירה
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setLeaveConfirm(false)
                void leaveForm()
              }}
            >
              נסיון שמירה וחזרה
            </Button>
          </>
        }
      >
        <p className="t-body">השמירה האחרונה נכשלה. לצאת בכל זאת?</p>
      </AlertDialog>

      <AlertDialog
        open={Boolean(removeTarget)}
        status="danger"
        title={removeTarget ? eventResponderRemoveConfirm(removeTarget.full_name) : 'הסרת מתנדב'}
        onClose={() => setRemoveTarget(null)}
        footer={
          <>
            <Button
              variant="destructive"
              onClick={() => {
                if (removeTarget) removeResponder(removeTarget.key)
              }}
            >
              הסרה
            </Button>
            <Button variant="secondary" onClick={() => setRemoveTarget(null)}>
              ביטול
            </Button>
          </>
        }
      />

      <EventSaveRulesDialog
        open={Boolean(notifyPrompt)}
        issues={notifyPrompt?.issues ?? []}
        onBack={revertNotifyPrompt}
        onProceed={() => {
          const options = notifyPrompt?.options
          const issues = notifyPrompt?.issues ?? []
          overnightConfirmed.current.add('event')
          setNotifyPrompt(null)
          void persistLatest({
            ...options,
            overnightOk: true,
            futureDateOk: issues.some((issue) => issue.id === 'future_date') || options?.futureDateOk,
            revealErrors: true,
          })
        }}
      />

      <JointEventConfirmDialog
        open={jointPrompt !== null}
        onProceed={proceedJointSave}
        onCancel={() => setJointPrompt(null)}
      />

      <Dialog
        open={Boolean(sheetResponder)}
        title={sheetResponder?.full_name ?? 'מתנדב'}
        onClose={() => setSheetResponderKey(null)}
        form
        footer={
          <Button variant="ghost" block onClick={() => setSheetResponderKey(null)}>
            סגירה
          </Button>
        }
      >
        {sheetResponder ? (
          <ResponderLeadFields
            responder={sheetResponder}
            vehicleKinds={lookups.vehicleKinds}
            cancelled={draft.is_cancelled}
            onChangeKm={(total_km) => updateResponder(sheetResponder.key, { total_km })}
            onToggleMeans={(emergency_means) => {
              updateResponder(sheetResponder.key, { emergency_means })
              queueMicrotask(() => void persistLatest())
            }}
            busLane={draft.bus_lane}
            onToggleBusLane={(bus_lane) => {
              updateDraft({ bus_lane })
              queueMicrotask(() => void persistLatest())
            }}
            busLaneLocation={draft.bus_lane_location ?? ''}
            onChangeBusLaneLocation={(bus_lane_location) =>
              updateDraft({ bus_lane_location })
            }
            onPersist={() => void persistLatest()}
            onBumpTreated={(kindId, delta) => bumpTreated(sheetResponder.key, kindId, delta)}
          />
        ) : null}
      </Dialog>
    </div>
  )
}

function ResponderLeadFields({
  responder,
  vehicleKinds,
  cancelled,
  onChangeKm,
  onToggleMeans,
  busLane,
  onToggleBusLane,
  busLaneLocation,
  onChangeBusLaneLocation,
  onPersist,
  onBumpTreated,
}: {
  responder: ResponderDraft
  vehicleKinds: { id: string; name: string }[]
  cancelled: boolean
  onChangeKm: (value: string) => void
  onToggleMeans: (value: boolean) => void
  busLane: boolean
  onToggleBusLane: (value: boolean) => void
  /** Set on the regular event form. Absent on the live cockpit form. */
  busLaneLocation?: string
  onChangeBusLaneLocation?: (value: string) => void
  onPersist: () => void
  onBumpTreated: (kindId: string, delta: number) => void
}) {
  const busLaneLocationField =
    onChangeBusLaneLocation != null ? (
      <div className="bus-lane-row__location">
        <TextField
          label="מיקום הנת״צ"
          value={busLaneLocation ?? ''}
          maxLength={BUS_LANE_LOCATION_MAX_LENGTH}
          onChange={(event) =>
            onChangeBusLaneLocation(busLaneLocationForInput(event.target.value))
          }
          onBlur={onPersist}
        />
      </div>
    ) : null

  return (
    <>
      <TextField
        label="קילומטרים"
        numeric={responder.hasVehicle}
        inputMode={responder.hasVehicle ? 'numeric' : undefined}
        pattern={responder.hasVehicle ? '[0-9]*' : undefined}
        maxLength={responder.hasVehicle ? LEAD_KM_MAX_DIGITS : undefined}
        hint={responder.hasVehicle ? over60kmHint(responder.total_km) : undefined}
        value={responder.hasVehicle ? responder.total_km : NO_VEHICLE_KM_PLACEHOLDER}
        disabled={!responder.hasVehicle}
        readOnly={!responder.hasVehicle}
        onChange={(event) => onChangeKm(leadKmForInput(event.target.value))}
        onBlur={onPersist}
      />
      <Toggle
        label="אמצעים"
        checked={responder.emergency_means}
        onChange={onToggleMeans}
      />
      {busLaneLocationField ? (
        <div className="bus-lane-row">
          <div className="bus-lane-row__toggle">
            <Toggle
              label="נת״צ"
              checked={busLane}
              onChange={onToggleBusLane}
            />
          </div>
          {busLaneLocationField}
        </div>
      ) : (
        <Toggle
          label="נת״צ"
          checked={busLane}
          onChange={onToggleBusLane}
        />
      )}
      <div className="assignment-card__treated">
        <p className="t-label text-secondary">רכבים שטופלו</p>
        <div className="assignment-card__steppers">
          {vehicleKinds.map((kind) => {
            const quantity =
              responder.treated.find((row) => row.vehicle_kind_id === kind.id)?.quantity ?? 0
            return (
              <CounterStepper
                key={kind.id}
                label={kind.name}
                value={quantity}
                disabled={cancelled}
                onDelta={(delta) => onBumpTreated(kind.id, delta)}
              />
            )
          })}
        </div>
        {vehicleKinds.length === 0 ? (
          <p className="t-caption text-muted">אין סוגי רכב ברשימה הסגורה. הוסיפו פריטים במסך הגדרות.</p>
        ) : null}
      </div>
    </>
  )
}

function EventTimes({
  startTime,
  endTime,
  onChangeStart,
  onChangeEnd,
  onPersist,
}: {
  startTime: string
  endTime: string
  onChangeStart: (value: string) => void
  onChangeEnd: (value: string) => void
  onPersist: () => void
}) {
  const endInputRef = useRef<HTMLInputElement | null>(null)

  return (
    <div className="event-date-times">
      <div className="event-date-times__fields">
        <div>
          <FieldNote field="started_at" />
          <TimeField
            label="זמן התחלה"
            value={startTime}
            onChange={onChangeStart}
            onBlur={onPersist}
            onComplete={() => {
              const input = endInputRef.current
              if (!input) return
              input.focus()
              input.select()
            }}
          />
        </div>
        <div>
          <FieldNote field="ended_at" />
          <TimeField
            label="זמן סיום"
            value={endTime}
            onChange={onChangeEnd}
            onBlur={onPersist}
            inputRef={endInputRef}
          />
        </div>
      </div>
    </div>
  )
}

function parseStoredDraft(raw: string, fallback: EventFormDraft): EventFormDraft {
  if (!raw) return fallback
  try {
    const parsed = JSON.parse(raw) as EventFormDraft
    if (!parsed || !Array.isArray(parsed.responders)) return fallback
    return parsed
  } catch {
    return fallback
  }
}

function toLockedKmRow(row: ResponderDraft) {
  return {
    assignmentId: row.assignmentId,
    hasVehicle: row.hasVehicle,
    totalKm: row.total_km,
  }
}

function LockedEventKmFields({
  draft,
  stored,
  saving,
  onChangeKm,
  onSave,
}: {
  draft: EventFormDraft
  stored: EventFormDraft
  saving: boolean
  onChangeKm: (key: string, totalKm: string) => void
  onSave: () => void
}) {
  if (stored.responders.length === 0) return null
  const anyFillable = stored.responders.some((row) =>
    lockedLeadKmFillable({ hasVehicle: row.hasVehicle, totalKm: row.total_km }),
  )
  return (
    <div className="event-form__panel event-form__panel--locked-km stack-4">
      {stored.responders.map((storedRow) => {
        const current =
          draft.responders.find(
            (row) => row.assignmentId && row.assignmentId === storedRow.assignmentId,
          ) ?? storedRow
        const fillable = lockedLeadKmFillable({
          hasVehicle: storedRow.hasVehicle,
          totalKm: storedRow.total_km,
        })
        const value = fillable
          ? current.total_km
          : storedRow.hasVehicle
            ? storedRow.total_km
            : NO_VEHICLE_KM_PLACEHOLDER
        return (
          <div key={storedRow.key} className="stack-3">
            <p className="t-body-strong">
              {storedRow.full_name}{' '}
              <span className="t-caption text-muted">
                או״ק <span className={monoClass(storedRow.callsign)}>{storedRow.callsign}</span>
              </span>
            </p>
            <TextField
              label="קילומטרים"
              numeric={storedRow.hasVehicle}
              inputMode={fillable ? 'numeric' : undefined}
              pattern={fillable ? '[0-9]*' : undefined}
              maxLength={fillable ? LEAD_KM_MAX_DIGITS : undefined}
              hint={storedRow.hasVehicle ? over60kmHint(fillable ? current.total_km : storedRow.total_km) : undefined}
              value={value}
              disabled={!fillable}
              readOnly={!fillable}
              onChange={(event) => {
                if (!fillable) return
                onChangeKm(current.key, leadKmForInput(event.target.value))
              }}
            />
          </div>
        )
      })}
      {anyFillable ? (
        <Button block loading={saving} loadingLabel="שומר…" onClick={onSave}>
          שמירה
        </Button>
      ) : null}
    </div>
  )
}
