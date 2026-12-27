import { useEffect, useMemo, useRef, useState } from 'react'
import { Calendar, ChevronRight, Plus, Search, Trash2, UserRound } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { fieldsMatchQuery, sortByCallsignForNumericQuery } from '../lib/searchQuery'
import {
  fetchAssignableUsers,
  fetchEventLookups,
  todayJerusalem,
  type AssignableUser,
  type LookupOption,
} from '../lib/eventForm'
import { isAssignableVolunteerStatus } from '../lib/volunteerStatus'
import {
  computeTotalKm,
  replaceUntouchedShiftHours,
  fillDefaultShiftHours,
  formatJerusalemTimeOfDay,
  resolveShiftFormStash,
  saveShiftForm,
  SHIFT_CREW_ERROR,
  shiftFormStashFrom,
  shiftStatusFromDraft,
  summarizeShiftSaveErrors,
  validateShiftSave,
  type ShiftFormDraft,
  type ShiftFormStash,
  type ShiftSaveError,
} from '../lib/shiftForm'
import { lastSavedByLabel } from '../lib/shiftBornEvents'
import { crewEditExpired, SHIFT_CREW_EDIT_EXPIRED_MESSAGE } from '../lib/shiftCrewEditLimit'
import { fetchShiftReopenedUntil } from '../lib/shiftReopen'
import { canCreateShift, canManageShifts } from '../lib/shiftEditAccess'
import {
  canEditShiftOdometer,
  PERSONAL_CAR_ODOMETER_ADMIN_ONLY,
  withReadingsKeptWhenReadOnly,
  type ShiftReadings,
} from '../lib/shiftOdometerAccess'
import { treatmentDetailCounter } from '../lib/treatmentDetail'
import {
  eventToLogSnapshot,
  isShiftOdometerOptional,
  SHIFT_ODOMETER_OPTIONAL_HINT,
} from '../lib/shiftLogStatus'
import {
  bornRowsToSave,
  saveShiftBornEventFill,
  shiftBornEventFillRowsFrom,
  type ShiftBornEventFillRow,
} from '../lib/shiftBornFill'
import {
  SHIFT_TOO_EARLY_MESSAGE,
  canEditShiftByDate,
  fetchShiftDetail,
  SHIFT_KIND_OPTIONS,
  VEHICLE_TYPE_LABELS,
  type ShiftKind,
  type ShiftVehicleType,
} from '../lib/shifts'
import { digitsOnly, formatPlate, monoClass, policeEventIdForInput, POLICE_EVENT_ID_MAX_LENGTH } from '../lib/format'
import { captureEvent } from '../lib/posthog'
import { supabase } from '../lib/supabase'
import {
  convertedFromMilesHint,
  odometerFieldLabels,
  odometerUnitOf,
  shiftOdometerUnit,
  type OdometerUnit,
} from '../lib/odometerUnit'
import { pickDefaultPersonalVehicleId, queryVehiclesWithDefaultFallback } from '../lib/defaultVehicle'
import { Avatar } from '../components/ui/Avatar'
import { Button, IconButton } from '../components/ui/Button'
import { CounterStepper } from '../components/ui/CounterStepper'
import { EmptyState } from '../components/ui/EmptyState'
import { FormStickyFooter } from '../components/ui/FormStickyFooter'
import { AlertDialog } from '../components/ui/AlertDialog'
import {
  clearFillDraft,
  fillDraftSavedLabel,
  readFillDraft,
  stashFillDraft,
} from '../lib/fillDraftStash'
import { shouldKeepLiveFormBoot } from '../lib/formDraftSurvival'
import { SelectField } from '../components/ui/SelectField'
import { TextAreaField } from '../components/ui/TextAreaField'
import { DateField } from '../components/ui/DateField'
import { TimeField } from '../components/ui/TimeField'
import { TextField } from '../components/ui/TextField'
import { EventListSkeleton } from '../components/ui/Skeleton'
import { StampChip } from '../components/ui/StampChip'
import { useToast } from '../components/ui/Toast'
import { shiftStamp } from '../lib/status'

type ShiftFormPageProps = {
  shiftId?: string
  onBack: () => void
  onSaved: (shiftId: string) => void
}

type PersonalVehicleOption = {
  id: string
  user_id: string
  plate_number: string
  model: string
  is_default: boolean
  odometer_unit: OdometerUnit
}

type FieldErrors = Partial<Record<ShiftSaveError['field'], string>> & { form?: string }

/** `error`: the load itself failed (network), which is not a permission answer. */
type LoadState = 'loading' | 'ready' | 'denied' | 'too_early' | 'too_late' | 'error'

const SHIFT_STASH_SCOPE = 'shiftForm'
const SHIFT_STASH_DEBOUNCE_MS = 600

const VEHICLE_OPTIONS: { value: ShiftVehicleType; label: string }[] = [
  { value: 'patrol_north', label: VEHICLE_TYPE_LABELS.patrol_north },
  { value: 'patrol_center', label: VEHICLE_TYPE_LABELS.patrol_center },
  { value: 'personal', label: VEHICLE_TYPE_LABELS.personal },
]

function emptyDraft(): ShiftFormDraft {
  return {
    status: 'in_progress',
    shift_date: todayJerusalem(),
    shift_kind: 'morning',
    vehicle_type: 'patrol_north',
    personal_vehicle_id: null,
    responder_ids: [],
    event_ids: [],
    odometer_start: null,
    odometer_end: null,
    total_km: null,
    notes: '',
    event_type_counts: [],
    treated_vehicle_counts: [],
    cancelled_count: 0,
    ...fillDefaultShiftHours({ start_time: '', end_time: '' }, 'morning'),
    is_legacy: false,
  }
}

function parseOptionalNumber(value: string): number | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  const n = Number(trimmed)
  return Number.isFinite(n) ? n : null
}

function numberToInput(value: number | null): string {
  return value == null ? '' : String(value)
}

function fieldErrorsFrom(list?: Array<{ field: string; message: string }>): FieldErrors {
  if (!list?.length) return {}
  const next: FieldErrors = {}
  for (const row of list) next[row.field as keyof FieldErrors] = row.message
  return next
}

/** `keepVehicleId`: the shift's saved vehicle stays listed even if archived since. */
async function fetchVehiclesForResponders(
  responderIds: string[],
  keepVehicleId: string | null,
): Promise<PersonalVehicleOption[]> {
  if (responderIds.length === 0) return []
  const rows = await queryVehiclesWithDefaultFallback<PersonalVehicleOption>(
    'id, user_id, plate_number, model, is_default, odometer_unit',
    async (select) => {
      const query = supabase.from('vehicles').select(select).in('user_id', responderIds)
      const { data, error } = await (keepVehicleId
        ? query.or(`archived.eq.false,id.eq.${keepVehicleId}`)
        : query.eq('archived', false)
      ).order('plate_number', { ascending: true })
      return { data, error }
    },
  )
  return rows.map((row) => ({
    id: String(row.id),
    user_id: String(row.user_id),
    plate_number: String(row.plate_number),
    model: String(row.model ?? ''),
    is_default: Boolean(row.is_default),
    odometer_unit: odometerUnitOf(row.odometer_unit),
  }))
}

export function ShiftFormPage({ shiftId, onBack, onSaved }: ShiftFormPageProps) {
  const { user, roles } = useAuth()
  const { show } = useToast()
  const canManage = canManageShifts(roles)
  const assignSearchRef = useRef<HTMLInputElement>(null)

  const [draft, setDraft] = useState<ShiftFormDraft | null>(null)
  const [roster, setRoster] = useState<AssignableUser[]>([])
  const [assignedProfiles, setAssignedProfiles] = useState<
    Map<string, { full_name: string; callsign: string }>
  >(new Map())
  const [eventTypes, setEventTypes] = useState<LookupOption[]>([])
  const [roads, setRoads] = useState<LookupOption[]>([])
  const [personalVehicles, setPersonalVehicles] = useState<PersonalVehicleOption[]>([])
  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [localSavedAt, setLocalSavedAt] = useState<number | null>(null)
  const [restoredFromDevice, setRestoredFromDevice] = useState(false)
  const [leaveConfirm, setLeaveConfirm] = useState(false)
  const [dirty, setDirty] = useState(false)
  const stashLatest = useRef<(() => void) | null>(null)
  const stashTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [saving, setSaving] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerQuery, setPickerQuery] = useState('')
  const [lastSavedName, setLastSavedName] = useState<string | null>(null)
  const [bornRows, setBornRows] = useState<ShiftBornEventFillRow[]>([])
  /** A teammate saved after the restored device copy was typed. */
  const [stashBehindServer, setStashBehindServer] = useState(false)
  const bornRowsRef = useRef<ShiftBornEventFillRow[]>([])
  /** The vehicle on the saved shift. Never swapped out from under an edit. */
  const savedVehicleId = useRef<string | null>(null)
  const savedVehicleType = useRef<string | null>(null)
  const savedReadings = useRef<ShiftReadings>({
    odometer_start: null,
    odometer_end: null,
    total_km: null,
  })
  const savedOdometerUnit = useRef<OdometerUnit>('km')

  const draftRef = useRef<ShiftFormDraft | null>(null)
  const canEditResponders = canManage

  const dirtyRef = useRef(false)
  const hoursTypedRef = useRef(false)
  useEffect(() => {
    draftRef.current = draft
  }, [draft])
  useEffect(() => {
    dirtyRef.current = dirty
  }, [dirty])
  useEffect(() => {
    bornRowsRef.current = bornRows
  }, [bornRows])

  const userId = user?.id

  useEffect(() => {
    if (!userId) {
      setLoadState('denied')
      return
    }

    // Create: lead/admin only
    if (!shiftId && !canCreateShift(roles)) {
      setLoadState('denied')
      return
    }

    // Keep typed create / same-shift edit across auth object churn on tab focus.
    const live = draftRef.current
    const sameEdit = Boolean(shiftId && live?.id === shiftId)
    const typedCreate = Boolean(!shiftId && live && !live.id && dirtyRef.current)
    if (shouldKeepLiveFormBoot({ loadState, hasTypedDraft: sameEdit || typedCreate })) {
      return
    }

    let active = true
    setLoadState('loading')

    const lookupsPromise = canManage
      ? Promise.all([fetchAssignableUsers(), fetchEventLookups()])
      : Promise.all([Promise.resolve([] as AssignableUser[]), fetchEventLookups()])

    Promise.all([lookupsPromise, shiftId ? fetchShiftDetail(shiftId) : Promise.resolve(null)])
      .then(async ([[nextRoster, lookups], existing]) => {
        if (!active) return

        if (shiftId && !existing) {
          setLoadState('denied')
          return
        }

        if (existing && !canManage) {
          const assigned = existing.responders.some((row) => row.responder_id === userId)
          if (!assigned) {
            setLoadState('denied')
            return
          }
          if (!canEditShiftByDate(existing.shift_date)) {
            setLoadState('too_early')
            return
          }
          const reopenedUntil = await fetchShiftReopenedUntil(existing.id)
          if (!active) return
          if (crewEditExpired({ ...existing, crew_reopened_until: reopenedUntil }, new Date())) {
            setLoadState('too_late')
            return
          }
        }

        setRoster(nextRoster)
        setEventTypes(lookups.eventTypes)
        setRoads(lookups.roads)

        if (existing) {
          const profiles = new Map<string, { full_name: string; callsign: string }>()
          for (const row of existing.responders) {
            if (row.profile) {
              profiles.set(row.responder_id, {
                full_name: row.profile.full_name,
                callsign: row.profile.callsign,
              })
            }
          }
          setAssignedProfiles(profiles)

          const nextDraft: ShiftFormDraft = {
            id: existing.id,
            status: existing.status,
            shift_date: existing.shift_date,
            shift_kind: existing.shift_kind,
            vehicle_type: existing.vehicle_type,
            personal_vehicle_id: existing.personal_vehicle_id,
            responder_ids: existing.responders.map((row) => row.responder_id),
            event_ids: existing.linked_events.map((row) => row.event_id),
            odometer_start: existing.odometer_start,
            odometer_end: existing.odometer_end,
            total_km: existing.total_km,
            notes: existing.notes ?? '',
            event_type_counts: existing.event_type_counts.map((row) => ({
              event_type_id: row.event_type_id,
              count: row.count,
            })),
            treated_vehicle_counts: [],
            cancelled_count: 0,
            start_time: formatJerusalemTimeOfDay(existing.starts_at),
            end_time: formatJerusalemTimeOfDay(existing.ends_at),
            is_legacy: !existing.starts_at,
            expected_updated_at: existing.updated_at,
          }
          draftRef.current = nextDraft
          hoursTypedRef.current = true
          setLastSavedName(existing.last_saved?.full_name ?? null)
          savedVehicleId.current = existing.personal_vehicle_id
          savedVehicleType.current = existing.vehicle_type
          savedReadings.current = {
            odometer_start: existing.odometer_start,
            odometer_end: existing.odometer_end,
            total_km: existing.total_km,
          }
          savedOdometerUnit.current = odometerUnitOf(existing.odometer_unit)
        } else {
          draftRef.current = emptyDraft()
          hoursTypedRef.current = false
          setAssignedProfiles(new Map())
          setLastSavedName(null)
          savedVehicleId.current = null
          savedVehicleType.current = null
        }

        // A device copy exists only if edits were typed after the last successful
        // save. Put them back on top of the server copy and its tokens, and say so.
        const stashed = readFillDraft<ShiftFormStash>(
          SHIFT_STASH_SCOPE,
          shiftId ?? 'new',
          Date.now(),
        )
        const resolved = resolveShiftFormStash(
          {
            draft: draftRef.current,
            bornRows: shiftBornEventFillRowsFrom(existing?.born_events ?? []),
          },
          stashed?.draft ?? null,
        )
        const restoredDraft = withReadingsKeptWhenReadOnly(
          resolved.draft,
          savedReadings.current,
          canEditShiftOdometer({
            roles,
            vehicleType: resolved.draft.vehicle_type,
            savedVehicleType: savedVehicleType.current,
          }),
        )
        draftRef.current = restoredDraft
        setDraft(restoredDraft)
        bornRowsRef.current = resolved.bornRows
        setBornRows(resolved.bornRows)
        if (resolved.restored && stashed) {
          setLocalSavedAt(stashed.savedAt)
          setRestoredFromDevice(true)
          setStashBehindServer(resolved.serverMovedOn)
          setDirty(true)
        }

        setLoadState('ready')
      })
      .catch(() => {
        if (active) setLoadState('error')
      })

    return () => {
      active = false
    }
    // loadState / dirty intentionally omitted — only boot / switch shiftId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManage, shiftId, userId])

  useEffect(() => {
    if (!draft) return
    let active = true
    fetchVehiclesForResponders(draft.responder_ids, savedVehicleId.current)
      .then((rows) => {
        if (!active) return
        setPersonalVehicles(rows)
        const keep = new Set(rows.map((row) => row.id))
        const current = draftRef.current
        if (!current) return
        let nextId = current.personal_vehicle_id
        if (nextId && !keep.has(nextId)) nextId = null
        if (!nextId && current.vehicle_type === 'personal') {
          nextId = pickDefaultPersonalVehicleId(
            rows.map((row) => ({
              id: row.id,
              userId: row.user_id,
              isDefault: row.is_default,
            })),
            current.responder_ids,
          )
        }
        if (nextId !== current.personal_vehicle_id) {
          updateDraft({ personal_vehicle_id: nextId })
        }
      })
      .catch(() => {
        if (active) setPersonalVehicles([])
      })
    return () => {
      active = false
    }
    // Only refetch when crew changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.responder_ids.join('|')])

  const pickerOptions = useMemo(() => {
    if (!draft) return []
    const taken = new Set(draft.responder_ids)
    const needle = pickerQuery.trim()
    const matches = roster.filter((person) => {
      if (taken.has(person.id)) return false
      if (!isAssignableVolunteerStatus(person.volunteerStatus)) return false
      if (!needle) return true
      return fieldsMatchQuery([person.full_name, person.callsign], needle)
    })
    return sortByCallsignForNumericQuery(matches, needle)
  }, [draft, roster, pickerQuery])

  const assignedPeople = useMemo(() => {
    if (!draft) return []
    return draft.responder_ids.map((id) => {
      const person = roster.find((row) => row.id === id)
      if (person) return person
      const profile = assignedProfiles.get(id)
      return {
        id,
        full_name: profile?.full_name ?? 'מתנדב',
        callsign: profile?.callsign ?? '—',
      }
    })
  }, [draft, roster, assignedProfiles])

  const canEditOdometer = canEditShiftOdometer({
    roles,
    vehicleType: draft?.vehicle_type ?? null,
    savedVehicleType: savedVehicleType.current,
  })

  function odometerUnitFor(current: ShiftFormDraft): OdometerUnit {
    const privateCar = personalVehicles.find((row) => row.id === current.personal_vehicle_id)
    const saved = savedVehicleType.current && {
      vehicle_type: savedVehicleType.current,
      personal_vehicle_id: savedVehicleId.current,
      odometer_start: savedReadings.current.odometer_start,
      odometer_end: savedReadings.current.odometer_end,
      odometer_unit: savedOdometerUnit.current,
    }
    return shiftOdometerUnit(current, privateCar?.odometer_unit ?? null, saved || null)
  }

  const odometerUnit = draft ? odometerUnitFor(draft) : 'km'
  const odometerLabels = odometerFieldLabels(odometerUnit)
  const computedKm = draft
    ? computeTotalKm(draft.odometer_start, draft.odometer_end, odometerUnit)
    : null

  function typeHour(patch: Partial<Pick<ShiftFormDraft, 'start_time' | 'end_time'>>) {
    hoursTypedRef.current = true
    updateDraft(patch)
  }

  function hoursForNewKind(kind: ShiftKind) {
    const typedHours = draftRef.current ?? draft
    if (hoursTypedRef.current && typedHours) return fillDefaultShiftHours(typedHours, kind)
    return replaceUntouchedShiftHours(kind)
  }

  function updateDraft(patch: Partial<ShiftFormDraft>) {
    setDraft((current) => {
      if (!current) return current
      const patched = { ...current, ...patch }
      const next = withReadingsKeptWhenReadOnly(
        patched,
        savedReadings.current,
        canEditShiftOdometer({
          roles,
          vehicleType: patched.vehicle_type,
          savedVehicleType: savedVehicleType.current,
        }),
      )
      draftRef.current = next
      return next
    })
    setDirty(true)
    // Clear the errors the edit could have resolved, so a corrected field stops
    // showing red before the next save attempt. The odometer rule is cross-field, so
    // editing either reading clears the error that lives on the end field.
    const touched = Object.keys(patch) as (keyof ShiftFormDraft)[]
    const clears = touched.filter((key) => key in errors)
    const clearsOdometer =
      'odometer_start' in patch || 'odometer_end' in patch ? Boolean(errors.odometer_end) : false

    if (errors.form || clears.length > 0 || clearsOdometer) {
      setErrors((current) => {
        const next: FieldErrors = { ...current, form: undefined }
        for (const key of clears) delete next[key as keyof FieldErrors]
        if (clearsOdometer) next.odometer_end = undefined
        return next
      })
    }
  }

  // Device-local mirror. ~24 controls behind one save, on the more interruptible of
  // the two documentation flows — the volunteer is often still standing at the vehicle.
  useEffect(() => {
    if (!draft || loadState !== 'ready') return
    const key = shiftId ?? 'new'
    // Only edits are worth a device copy. An untouched form stashed on backgrounding
    // would later be restored over a teammate's newer save.
    if (!dirty) {
      stashLatest.current = null
      return
    }
    const flush = () => {
      const current = draftRef.current
      if (!current) return
      stashFillDraft(
        SHIFT_STASH_SCOPE,
        key,
        shiftFormStashFrom(current, bornRowsRef.current),
        Date.now(),
      )
      setLocalSavedAt(Date.now())
    }
    stashLatest.current = flush

    if (stashTimer.current) clearTimeout(stashTimer.current)
    stashTimer.current = setTimeout(flush, SHIFT_STASH_DEBOUNCE_MS)
    return () => {
      if (stashTimer.current) clearTimeout(stashTimer.current)
    }
  }, [draft, bornRows, dirty, loadState, shiftId])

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

  function requestLeave() {
    if (dirty) {
      setLeaveConfirm(true)
      return
    }
    onBack()
  }

  function bumpTypeCount(eventTypeId: string, delta: number) {
    setDraft((current) => {
      if (!current) return current
      const prev =
        current.event_type_counts.find((row) => row.event_type_id === eventTypeId)?.count ?? 0
      const count = Math.min(99, Math.max(0, prev + delta))
      const others = current.event_type_counts.filter((row) => row.event_type_id !== eventTypeId)
      const next: ShiftFormDraft = {
        ...current,
        event_type_counts: [...others, { event_type_id: eventTypeId, count }],
      }
      draftRef.current = next
      return next
    })
    setDirty(true)
  }

  function typeCountValue(eventTypeId: string): number {
    return draft?.event_type_counts.find((row) => row.event_type_id === eventTypeId)?.count ?? 0
  }

  function patchBornDraft(eventId: string, patch: Partial<ShiftBornEventFillRow['draft']>) {
    setBornRows((current) =>
      current.map((row) =>
        row.id === eventId ? { ...row, draft: { ...row.draft, ...patch } } : row,
      ),
    )
    setDirty(true)
  }

  function openAssigner() {
    setPickerOpen(true)
    queueMicrotask(() => assignSearchRef.current?.focus())
  }

  function assignResponder(person: AssignableUser) {
    if (!draft || !canEditResponders) return
    if (draft.responder_ids.includes(person.id)) return
    if (draft.responder_ids.length >= 3) {
      show(SHIFT_CREW_ERROR, 'alert')
      return
    }
    setAssignedProfiles((current) => {
      const next = new Map(current)
      next.set(person.id, { full_name: person.full_name, callsign: person.callsign })
      return next
    })
    updateDraft({ responder_ids: [...draft.responder_ids, person.id] })
    setPickerQuery('')
    setPickerOpen(false)
    setErrors((current) => ({ ...current, responder_ids: undefined }))
  }

  function removeResponder(responderId: string) {
    if (!draft || !canEditResponders) return
    updateDraft({
      responder_ids: draft.responder_ids.filter((id) => id !== responderId),
    })
    setErrors((current) => ({ ...current, responder_ids: undefined }))
  }

  async function handleSave() {
    const typed = draftRef.current
    if (!typed || !user) return

    const canEditOdometerNow = canEditShiftOdometer({
      roles,
      vehicleType: typed.vehicle_type,
      savedVehicleType: savedVehicleType.current,
    })
    const current = withReadingsKeptWhenReadOnly(
      typed,
      savedReadings.current,
      canEditOdometerNow,
    )
    const fieldErrors = validateShiftSave(current, { canEditOdometer: canEditOdometerNow })
    if (fieldErrors.length > 0) {
      setErrors({
        ...fieldErrorsFrom(fieldErrors),
        form: summarizeShiftSaveErrors(fieldErrors),
      })
      show(fieldErrors[0]?.message ?? 'לא ניתן לשמור את המשמרת', 'alert')
      return
    }

    const typedUnit = odometerUnitFor(current)
    setSaving(true)
    setErrors({})

    // Only rows edited here: rewriting untouched rows collides with teammates
    // working in the shared report.
    for (const row of bornRowsToSave(bornRowsRef.current)) {
      const fill = await saveShiftBornEventFill({
        eventId: row.id,
        expectedUpdatedAt: row.expected_updated_at,
        draft: row.draft,
        complete: false,
      })
      if (!fill.ok) {
        setSaving(false)
        setErrors({ form: fill.error })
        show(fill.error, 'alert')
        return
      }
      const savedRows = bornRowsRef.current.map((item) =>
        item.id === row.id
          ? { ...item, expected_updated_at: fill.updated_at, saved: row.draft }
          : item,
      )
      bornRowsRef.current = savedRows
      setBornRows(savedRows)
    }

    const result = await saveShiftForm(current, user.id, {
      syncResponders: canManage,
      canEditIdentity: canManage,
      canEditOdometer: canEditOdometerNow,
      odometerUnit: typedUnit,
      responderNames: Object.fromEntries(
        assignedPeople.map((person) => [person.id, person.full_name]),
      ),
    })
    setSaving(false)
    if (!result.ok) {
      // The shift row went through before a later step failed: keep its new
      // token, or the retry is refused as someone else's save.
      if (result.saved) {
        const { shiftId: savedId, updated_at } = result.saved
        const adopted = { ...current, id: savedId, expected_updated_at: updated_at }
        draftRef.current = adopted
        setDraft(adopted)
      }
      setErrors({ ...fieldErrorsFrom(result.fieldErrors), form: result.error })
      show(result.error, 'alert')
      return
    }
    const nextDraft = {
      ...current,
      id: result.shiftId,
      status: result.status,
      total_km: canEditOdometerNow
        ? computeTotalKm(current.odometer_start, current.odometer_end, typedUnit)
        : current.total_km,
    }
    savedVehicleType.current = current.vehicle_type
    savedVehicleId.current = current.personal_vehicle_id
    savedOdometerUnit.current = typedUnit
    savedReadings.current = {
      odometer_start: nextDraft.odometer_start,
      odometer_end: nextDraft.odometer_end,
      total_km: nextDraft.total_km,
    }
    draftRef.current = nextDraft
    setDraft(nextDraft)
    captureEvent('shift_saved', {
      shift_id: result.shiftId,
      is_new: !current.id,
    })
    setDirty(false)
    clearFillDraft(SHIFT_STASH_SCOPE, shiftId ?? 'new')
    show('המשמרת נשמרה', 'done')
    onSaved(result.shiftId)
  }

  if (loadState === 'too_early') {
    return (
      <EmptyState
        icon={<Calendar size={40} strokeWidth={1.75} />}
        title={SHIFT_TOO_EARLY_MESSAGE}
        action={
          <Button variant="secondary" onClick={onBack}>
            חזרה
          </Button>
        }
      />
    )
  }

  if (loadState === 'too_late') {
    return (
      <EmptyState
        icon={<Calendar size={40} strokeWidth={1.75} />}
        title={SHIFT_CREW_EDIT_EXPIRED_MESSAGE}
        action={
          <Button variant="secondary" onClick={onBack}>
            חזרה
          </Button>
        }
      />
    )
  }

  if (loadState === 'denied' || loadState === 'error') {
    return (
      <EmptyState
        icon={<UserRound size={40} strokeWidth={1.75} />}
        title={
          loadState === 'error'
            ? 'טעינת המשמרת נכשלה. בדקו את החיבור ונסו שוב.'
            : 'אין לך הרשאה לפעולה זו.'
        }
        action={
          <Button variant="secondary" onClick={onBack}>
            חזרה
          </Button>
        }
      />
    )
  }

  if (loadState === 'loading' || !draft) {
    return <EventListSkeleton count={4} />
  }

  const isEdit = Boolean(draft.id)
  const liveStatus = shiftStatusFromDraft(
    draft,
    bornRows.map((row) =>
      eventToLogSnapshot({
        status: row.status,
        police_event_id: policeEventIdForInput(row.draft.police_event_id) || null,
        treatment_detail: row.draft.treatment_detail || null,
        treatment_notes: row.draft.treatment_notes || null,
        road_id: row.draft.road_id || null,
        location: row.draft.location || null,
        treated: row.draft.treated,
      }),
    ),
  )
  const odometerOptional = isShiftOdometerOptional(draft.vehicle_type) && bornRows.length > 0
  const odometerHint = canEditOdometer
    ? odometerOptional
      ? SHIFT_ODOMETER_OPTIONAL_HINT
      : undefined
    : PERSONAL_CAR_ODOMETER_ADMIN_ONLY
  const title = isEdit ? 'עריכת משמרת' : 'משמרת חדשה'

  return (
    <div className="event-form">
      <div className="event-form__panel" data-theme="field">
        <header className="event-form__head">
          <button type="button" className="event-form__back" onClick={requestLeave}>
            <ChevronRight size={20} strokeWidth={1.75} aria-hidden="true" />
            <span>חזרה</span>
          </button>

          <div className="event-form__title-row">
            <div className="event-form__title-block">
              <h1 className="t-title">{title}</h1>
              {restoredFromDevice ? (
                <p className="banner banner--info t-body" role="status">
                  {stashBehindServer
                    ? 'שוחזרו פרטים שנשמרו במכשיר ולא נשמרו בשרת. מישהו שמר את המשמרת מאז. בדקו את הפרטים ולחצו על שמירה כדי לשמור את הגרסה שלכם.'
                    : 'שוחזרו פרטים שנשמרו במכשיר ולא נשמרו בשרת. בדקו אותם ולחצו על שמירה.'}
                </p>
              ) : null}
              {errors.form ? (
                <p className="t-caption field__hint--error" aria-live="polite">
                  {errors.form}
                </p>
              ) : (
                <p className="t-caption text-muted">
                  {lastSavedByLabel(lastSavedName) ?? 'מילוי יומן משמרת וסיכום אירועים.'}
                </p>
              )}
            </div>
            <StampChip {...shiftStamp(liveStatus)} header />
          </div>
        </header>

        <div className="event-form__sections">
          <section className="form-section">
            <h2 className="form-section__heading">
              <span className="form-section__counter">חלק א׳</span>
              <span>פרטי המשמרת</span>
            </h2>
            <div className="form-section__fields">
              <div className="event-form__grid">
                <DateField
                  label="תאריך"
                  required
                  disabled={!canManage}
                  value={draft.shift_date}
                  error={errors.shift_date}
                  onChange={(shiftDate) => {
                    updateDraft({ shift_date: shiftDate })
                    setErrors((current) => ({ ...current, shift_date: undefined }))
                  }}
                />

                <SelectField
                  label="שם משמרת"
                  required
                  disabled={!canManage}
                  value={draft.shift_kind}
                  error={errors.shift_kind}
                  options={SHIFT_KIND_OPTIONS}
                  onChange={(event) => {
                    const shift_kind = event.target.value as ShiftKind
                    updateDraft({
                      shift_kind,
                      ...(draft.is_legacy ? {} : hoursForNewKind(shift_kind)),
                    })
                    setErrors((current) => ({ ...current, shift_kind: undefined }))
                  }}
                />

                {draft.is_legacy ? null : (
                  <>
                    <TimeField
                      label="שעת התחלה"
                      required
                      disabled={!canManage}
                      value={draft.start_time}
                      error={errors.start_time}
                      onChange={(start_time) => typeHour({ start_time })}
                    />
                    <TimeField
                      label="שעת סיום"
                      required
                      disabled={!canManage}
                      value={draft.end_time}
                      error={errors.end_time}
                      onChange={(end_time) => typeHour({ end_time })}
                    />
                  </>
                )}

                <SelectField
                  label="סוג רכב"
                  required
                  disabled={!canManage}
                  value={draft.vehicle_type}
                  error={errors.vehicle_type}
                  options={VEHICLE_OPTIONS}
                  onChange={(event) => {
                    const vehicle_type = event.target.value as ShiftVehicleType
                    const personal_vehicle_id =
                      vehicle_type === 'personal'
                        ? draft.personal_vehicle_id ??
                          pickDefaultPersonalVehicleId(
                            personalVehicles.map((row) => ({
                              id: row.id,
                              userId: row.user_id,
                              isDefault: row.is_default,
                            })),
                            draft.responder_ids,
                          )
                        : null
                    updateDraft({
                      vehicle_type,
                      personal_vehicle_id,
                    })
                    setErrors((current) => ({
                      ...current,
                      vehicle_type: undefined,
                      personal_vehicle_id: undefined,
                    }))
                  }}
                />

                {draft.vehicle_type === 'personal' ? (
                  <SelectField
                    label="לוחית"
                    required
                    disabled={!canManage}
                    value={draft.personal_vehicle_id ?? ''}
                    error={errors.personal_vehicle_id}
                    placeholder={
                      draft.responder_ids.length === 0
                        ? 'יש לשבץ מתנדבים תחילה'
                        : personalVehicles.length === 0
                          ? 'אין לוחיות לרכב פרטי'
                          : 'בחירת לוחית'
                    }
                    options={personalVehicles.map((row) => ({
                      value: row.id,
                      label: `${formatPlate(row.plate_number)}${row.model ? ` · ${row.model}` : ''}${
                        row.is_default ? ' · ראשי' : ''
                      }`,
                    }))}
                    onChange={(event) => {
                      updateDraft({ personal_vehicle_id: event.target.value || null })
                      setErrors((current) => ({ ...current, personal_vehicle_id: undefined }))
                    }}
                  />
                ) : null}
              </div>
            </div>
          </section>

          <section className="form-section">
            <h2 className="form-section__heading">
              <span className="form-section__counter">חלק ב׳</span>
              <span>שיבוץ מתנדבים</span>
            </h2>
            <div className="form-section__fields">
              <div className="responder-assign">
                <div className="responder-assign__toolbar">
                  <p className="t-label text-secondary">
                    {assignedPeople.length === 0
                      ? 'טרם שובצו מתנדבים'
                      : `${assignedPeople.length} מתנדבים משובצים`}
                  </p>
                  {canEditResponders ? (
                    <Button
                      variant="secondary"
                      icon={<Plus size={20} strokeWidth={1.75} />}
                      onClick={() => (pickerOpen ? setPickerOpen(false) : openAssigner())}
                      aria-expanded={pickerOpen}
                    >
                      {pickerOpen ? 'סגירת שיבוץ' : 'שיבוץ מתנדבים'}
                    </Button>
                  ) : null}
                </div>

                {pickerOpen && canEditResponders ? (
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
                            ? 'אין משתמשים פעילים לשיבוץ.'
                            : 'לא נמצאו מתנדבים לשיבוץ'}
                        </li>
                      ) : (
                        pickerOptions.map((person) => (
                          <li key={person.id}>
                            <button
                              type="button"
                              className="responder-picker__option"
                              onClick={() => assignResponder(person)}
                            >
                              <Avatar name={person.full_name} />
                              <span className="responder-picker__meta">
                                <span className="t-body-strong">{person.full_name}</span>
                                <span className="t-caption text-muted">
                                  או״ק{' '}
                                  <span className={monoClass(person.callsign)}>{person.callsign}</span>
                                </span>
                              </span>
                              <span className="responder-picker__add t-caption">הוספה</span>
                            </button>
                          </li>
                        ))
                      )}
                    </ul>
                  </div>
                ) : null}
              </div>
              {errors.responder_ids ? (
                <p className="t-caption field__hint--error">{errors.responder_ids}</p>
              ) : null}

              {assignedPeople.length === 0 ? (
                <div className="assignment-empty">
                  <p className="t-body text-secondary">
                    {canEditResponders                      ? 'יש לשבץ מתנדבים למשמרת.'
                      : 'לא שובצו מתנדבים למשמרת זו.'}
                  </p>
                </div>
              ) : (
                <ul className="stack-3">
                  {assignedPeople.map((person) => (
                    <li key={person.id} className="assignment-card">
                      <div className="assignment-card__head">
                        <div className="assignment-card__toggle" style={{ cursor: 'default' }}>
                          <Avatar name={person.full_name} />
                          <span className="assignment-card__identity">
                            <span className="t-body-strong">{person.full_name}</span>
                            <span className="t-caption text-muted">
                              או״ק{' '}
                              <span className={monoClass(person.callsign)}>{person.callsign}</span>
                            </span>
                          </span>
                        </div>
                        {canEditResponders ? (
                          <IconButton label="הסרת מתנדב" onClick={() => removeResponder(person.id)}>
                            <Trash2 size={20} strokeWidth={1.75} />
                          </IconButton>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {draft.is_legacy ? (
            <section className="form-section">
              <h2 className="form-section__heading">
                <span className="form-section__counter">חלק ג׳</span>
                <span>סיכום אירועים</span>
              </h2>
              <div className="form-section__fields stack-4">
                <div className="assignment-card__treated">
                  <p className="t-label text-secondary">מספר אירועים לפי סוג</p>
                  <div className="assignment-card__steppers">
                    {eventTypes.map((type) => (
                      <CounterStepper
                        key={type.id}
                        label={type.name}
                        value={typeCountValue(type.id)}
                        onDelta={(delta) => bumpTypeCount(type.id, delta)}
                      />
                    ))}
                  </div>
                  {eventTypes.length === 0 ? (
                    <p className="t-caption text-muted">אין סוגי אירוע ברשימה הסגורה.</p>
                  ) : null}
                </div>
                {bornRows.length === 0 ? (
                  <p className="t-caption text-muted">
                    שמרו את מספר האירועים לפי סוג כדי ליצור אירועים למילוי מספר, מיקום ופרטי טיפול.
                  </p>
                ) : (
                  <div className="stack-4">
                    <p className="t-label text-secondary">מספר אירוע, מיקום ופרטי טיפול</p>
                    {bornRows.map((row) => (
                      <div key={row.id} className="stack-3">
                        <TextField
                          label={`מספר אירוע · ${row.typeName}`}
                          numeric
                          isolate
                          inputMode="numeric"
                          autoComplete="off"
                          pattern="[0-9]*"
                          maxLength={POLICE_EVENT_ID_MAX_LENGTH}
                          value={row.draft.police_event_id}
                          onChange={(event) =>
                            patchBornDraft(row.id, {
                              police_event_id: policeEventIdForInput(event.target.value),
                            })
                          }
                        />
                        <SelectField
                          label={`כביש · ${row.typeName}`}
                          searchable
                          searchPlaceholder="חיפוש כביש"
                          value={row.draft.road_id}
                          options={roads.map((road) => ({ value: road.id, label: road.name }))}
                          onChange={(event) =>
                            patchBornDraft(row.id, { road_id: event.target.value })
                          }
                        />
                        <TextField
                          label={`מיקום · ${row.typeName}`}
                          placeholder="למשל: מחלף שורק, לכיוון צפון"
                          value={row.draft.location}
                          onChange={(event) =>
                            patchBornDraft(row.id, { location: event.target.value })
                          }
                        />
                        <TextAreaField
                          label={`פירוט הטיפול · ${row.typeName}`}
                          counter={treatmentDetailCounter(row.draft.treatment_detail)}
                          value={row.draft.treatment_detail}
                          onChange={(event) =>
                            patchBornDraft(row.id, { treatment_detail: event.target.value })
                          }
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          ) : null}

          <section className="form-section">
            <h2 className="form-section__heading">
              <span className="form-section__counter">חלק ד׳</span>
              <span>קילומטרים והערות</span>
            </h2>
            <div className="form-section__fields">
              <div className="event-form__grid">
                <TextField
                  label={odometerLabels.start}
                  numeric
                  disabled={!canEditOdometer}
                  hint={odometerHint}
                  inputMode="numeric"
                  value={numberToInput(draft.odometer_start)}
                  onChange={(event) => {
                    updateDraft({
                      odometer_start: parseOptionalNumber(digitsOnly(event.target.value)),
                    })
                  }}
                />
                <TextField
                  label={odometerLabels.end}
                  numeric
                  disabled={!canEditOdometer}
                  hint={odometerHint}
                  inputMode="numeric"
                  error={errors.odometer_end}
                  value={numberToInput(draft.odometer_end)}
                  onChange={(event) => {
                    updateDraft({
                      odometer_end: parseOptionalNumber(digitsOnly(event.target.value)),
                    })
                  }}
                />
                <TextField
                  label="קילומטרים"
                  numeric
                  inputMode="numeric"
                  disabled
                  value={numberToInput(computedKm)}
                  hint={
                    odometerUnit === 'mi' && computedKm != null
                      ? convertedFromMilesHint(draft.odometer_start, draft.odometer_end)
                      : undefined
                  }
                  onChange={() => undefined}
                />
              </div>
              <TextAreaField
                label="הערות כלליות"
                value={draft.notes}
                onChange={(event) => updateDraft({ notes: event.target.value })}
              />
            </div>
          </section>
        </div>

        <FormStickyFooter>
          <div className="event-form__footer-actions">
            <Button block loading={saving} loadingLabel="שומר…" onClick={() => void handleSave()}>
              שמירה
            </Button>
            {localSavedAt ? (
              <p className="t-caption text-muted" aria-live="polite">
                {`נשמר במכשיר ${fillDraftSavedLabel(localSavedAt)}`}
              </p>
            ) : (
              <p className="t-caption text-muted">הפרטים נשמרים במכשיר עד לשמירה.</p>
            )}
          </div>
        </FormStickyFooter>

        <AlertDialog
          open={leaveConfirm}
          status="warning"
          title="לצאת מהטופס?"
          onClose={() => setLeaveConfirm(false)}
          footer={
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  setLeaveConfirm(false)
                  onBack()
                }}
              >
                יציאה
              </Button>
              <Button variant="ghost" onClick={() => setLeaveConfirm(false)}>
                חזרה לטופס
              </Button>
            </>
          }
        >
          <p className="t-body">
            יש פרטים שטרם נשמרו. הם נשמרו במכשיר ויחזרו כשתפתחו את הטופס שוב.
          </p>
        </AlertDialog>
      </div>
    </div>
  )
}
