import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ClipboardList, Plus, Search } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useFreezeViewer } from '../lib/freezeViewer'
import { textIncludesQuery } from '../lib/searchQuery'
import {
  UNIT_EVENTS_LIST_LIMIT,
  UNIT_EVENTS_LOAD_MORE_LABEL,
  UNIT_EVENTS_RECENT_EMPTY_TITLE,
  UNIT_EVENTS_WINDOW_DAYS,
  canUseEventListDeleteContext,
  deleteEvent,
  eventDeleteConfirmBody,
  eventDeleteConfirmTitle,
  fetchEvents,
  fetchEventsByIds,
  fetchMyEvents,
  filterUnitEventsForList,
  groupMineEventCards,
  mergeEventLists,
  missingSearchEventIds,
  ownFillCompletableAt,
  ownParticipation,
  ownResponderKm,
  searchUnitEventIds,
  unitEventsListHint,
  type EventListItem,
} from '../lib/events'
import {
  LEAD_ENTERED_LABEL,
  leadKmPendingNote,
  mineFillCtaLabel,
  mineInboxIsOpen,
  mineParticipationStamp,
  viewerStamp,
  overlayMissingKmOnDoneStamp,
  withCancelledAwaitingDocumentation,
  type EventStatus,
  type ParticipationStatus,
  type StampDescriptor,
} from '../lib/status'
import {
  shiftBornBeforeShiftDate,
  shiftBornFillCtaLabel,
  shiftBornFillStamp,
  mineShiftBornIsOpen,
} from '../lib/shiftBornEvents'
import {
  INCOMPLETE_FUEL_REFUND_NOTICE,
  shouldShowIncompleteFuelNotice,
} from '../lib/fuelAllocationPolicy'
import { formatDayHeading } from '../lib/format'
import { MINE_LOGGED_WINDOW_DAYS } from '../lib/mineListSections'
import {
  MINE_LOGGED_EMPTY_TITLE,
  MINE_PENDING_EMPTY_CAPTION,
  MINE_PENDING_EMPTY_TITLE,
  MINE_PENDING_EMPTY_VIEW_LOGGED,
  MINE_PENDING_TAB_LABEL,
  mineLoggedNoResultsTitle,
  shiftGroupPendingCaption,
  shiftGroupShouldStartOpen,
  type MineInboxTab,
} from '../lib/mineInbox'
import { isMineFillOverdue } from '../lib/overdueFill'
import { jerusalemToday } from '../lib/shifts'
import { Button } from '../components/ui/Button'
import { NewEventButtonShell } from '../components/ui/NewEventButtonShell'
import { AlertDialog } from '../components/ui/AlertDialog'
import { PointerContextMenu } from '../components/ui/PointerContextMenu'
import { DateGroup, DateGroups } from '../components/ui/DateGroups'
import { EmptyState } from '../components/ui/EmptyState'
import { Ledger, LedgerRow } from '../components/ui/Ledger'
import { EventListSkeleton, EventRowsSkeleton } from '../components/ui/Skeleton'
import { EventCard } from '../components/events/EventCard'
import { MineInboxTabs } from '../components/events/MineInboxTabs'
import { MineLoggedEventRow } from '../components/events/MineLoggedEventRow'
import { MineShiftEventGroup } from '../components/events/MineShiftEventGroup'
import { EventsTable } from '../components/events/EventsTable'
import { useToast } from '../components/ui/Toast'
import {
  readShowOthersCreatedEvents,
  readShowShiftEvents,
  shouldFilterUnitEventsToOwnCreated,
  writeShowOthersCreatedEvents,
  writeShowShiftEvents,
} from '../lib/unitEventsScope'
import {
  SHIFT_LEAD_EVENTS_RECENT_EMPTY_TITLE,
  SHIFT_LEAD_EVENTS_RECENT_HINT,
  SHOW_OLDER_UNIT_EVENTS_LABEL,
  readShowOlderUnitEvents,
  shouldApplyShiftLeadRecentWindow,
  writeShowOlderUnitEvents,
} from '../lib/shiftLeadEventsWindow'
import {
  incompleteLeadNoticeLabels,
  leadFacingMissingKm,
  partitionIncompleteEventsForViewer,
  leadEnteredAwaitingStamp,
  partialStampHoverText,
} from '../lib/eventIncomplete'
import { eventReleasedFromEvent } from '../lib/eventResponderRelease'
import { eventMissingLeadDoneDetails } from '../lib/eventStatus'
import {
  canSeeMissingKmAlert,
  fetchEventIdsMissingLeadKm,
  MISSING_KM_LIST_EMPTY_TITLE,
  shouldShowMissingKmAlert,
} from '../lib/missingKmAlert'
import { fetchEventIdsWithMedia } from '../lib/eventMedia'
import {
  activeRules,
  leadOptionsFromEvents,
  mineFilteredSections,
  readSessionQuery,
  readSessionRules,
  readSessionStatus,
  unitListPlan,
  unitListWindow,
  writeSessionQuery,
  writeSessionRules,
  writeSessionStatus,
  type EventListView,
  type FilterRule,
} from '../lib/eventFilters'
import { fetchFilterLookups, fetchRuleFilteredEvents, fetchRuleMatchingIds } from '../lib/eventFiltersApi'
import { deletePreset, listPresets, savePreset } from '../lib/eventFilterPresets'
import { MissingKmNote } from '../components/events/MissingKmNote'
import { EventFilters, type EventFiltersApi } from '../components/events/EventFilters'

/** Data boundary, so the dev harness can render the real page on fixtures. */
export type EventsPageApi = EventFiltersApi & {
  fetchEvents: typeof fetchEvents
  fetchMyEvents: typeof fetchMyEvents
  fetchEventsByIds: typeof fetchEventsByIds
  fetchRuleFilteredEvents: typeof fetchRuleFilteredEvents
  fetchRuleMatchingIds: typeof fetchRuleMatchingIds
  searchUnitEventIds: typeof searchUnitEventIds
  deleteEvent: typeof deleteEvent
  fetchEventIdsMissingLeadKm: typeof fetchEventIdsMissingLeadKm
  fetchEventIdsWithMedia: typeof fetchEventIdsWithMedia
}

const EVENTS_PAGE_API: EventsPageApi = {
  fetchEvents,
  fetchMyEvents,
  fetchEventsByIds,
  fetchRuleFilteredEvents,
  fetchRuleMatchingIds,
  searchUnitEventIds,
  deleteEvent,
  fetchEventIdsMissingLeadKm,
  fetchEventIdsWithMedia,
  fetchFilterLookups,
  listPresets,
  savePreset,
  deletePreset,
}

const MINE_DEFAULT_CAPTION = 'ממתינים לתיעוד: כולם · תועדו: 30 הימים האחרונים'
const RULES_HINT = 'מציג אירועים לפי תנאי הסינון, מכל התאריכים.'
const SEARCH_ALL_DATES_HINT = 'מציג תוצאות חיפוש מכל התאריכים.'
const MISSING_KM_LIST_HINT = 'מציג רק אירועים שחסר בהם ק״מ, מכל התאריכים.'
const RULES_CAPPED_HINT = `מוצגים ${UNIT_EVENTS_LIST_LIMIT} האירועים האחרונים שתואמים לסינון. הוסיפו תנאי כדי להגיע לישנים יותר.`

type EventsPageProps = {
  scope: 'unit' | 'mine'
  /** Command desktop renders the managerial table; every other surface uses cards. */
  asTable: boolean
  canCreate?: boolean
  onOpen: (eventId: string) => void
  onCreate?: () => void
  onFill?: (eventId: string) => void
  /** אירועים shows only the events the missing-ק״מ alert counts. The app shell holds it, so it survives opening an event. */
  missingKmOnly?: boolean
  onMissingKmOnlyChange?: (missingKmOnly: boolean) => void
  api?: EventsPageApi
}

export function EventsPage({
  scope,
  asTable,
  canCreate = false,
  onOpen,
  onCreate,
  onFill,
  missingKmOnly = false,
  onMissingKmOnlyChange,
  api = EVENTS_PAGE_API,
}: EventsPageProps) {
  const { user, roles } = useAuth()
  const { show } = useToast()
  const [events, setEvents] = useState<EventListItem[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [filter, setFilter] = useState<EventStatus | 'all'>(() => readSessionStatus(null, scope))
  const [query, setQuery] = useState(() => readSessionQuery(null, scope))
  const [filtersResetKey, setFiltersResetKey] = useState(0)
  const [showOthersCreated, setShowOthersCreated] = useState(readShowOthersCreatedEvents)
  const showOthersControl = shouldFilterUnitEventsToOwnCreated(roles)
  const [showShiftEvents, setShowShiftEvents] = useState(readShowShiftEvents)
  const [showOlderEvents, setShowOlderEvents] = useState(readShowOlderUnitEvents)
  const [rules, setRules] = useState<FilterRule[]>(() => readSessionRules(null, scope))
  const [rulesCapped, setRulesCapped] = useState(false)
  const [mineRuleIds, setMineRuleIds] = useState<ReadonlySet<string> | null>(null)
  const [mineRulesError, setMineRulesError] = useState(false)
  const [mineRulesRetry, setMineRulesRetry] = useState(0)
  // האירועים שלי has no unit toggles or 12-hour window: they cannot change that list.
  const view: EventListView =
    scope === 'mine'
      ? { status: filter, showShiftEvents: false, showOlder: false, showOthers: false, rules }
      : { status: filter, showShiftEvents, showOlder: showOlderEvents, showOthers: showOthersCreated, rules }
  const plan = unitListPlan({ roles, userId: user?.id, view })
  const rulesMode = scope === 'unit' && plan.rulesMode
  const recentList = scope === 'unit' && plan.recentWindow
  const createdById = plan.createdById
  // Rules query the database, so status and the shift chip refetch only then.
  const rulesKey = rulesMode
    ? JSON.stringify({ rules, status: filter, hideShiftEvents: !showShiftEvents })
    : ''
  const rulesQuery = useMemo(
    () =>
      rulesKey
        ? (JSON.parse(rulesKey) as {
            rules: FilterRule[]
            status: EventStatus | 'all'
            hideShiftEvents: boolean
          })
        : null,
    [rulesKey],
  )

  function clearAllFilters() {
    setFilter('all')
    writeSessionStatus('all', null, scope)
    changeQuery('')
    if (rules.length > 0) {
      setRules([])
      writeSessionRules([], null, scope)
    }
    setFiltersResetKey((key) => key + 1)
  }

  function changeQuery(next: string) {
    setQuery(next)
    writeSessionQuery(next, null, scope)
  }

  function applyView(next: EventListView) {
    setFilter(next.status)
    writeSessionStatus(next.status, null, scope)
    setRules(next.rules)
    writeSessionRules(next.rules, null, scope)
    if (scope === 'mine') return
    setShowShiftEvents(next.showShiftEvents)
    writeShowShiftEvents(next.showShiftEvents)
    setShowOlderEvents(next.showOlder)
    writeShowOlderUnitEvents(next.showOlder)
    setShowOthersCreated(next.showOthers)
    writeShowOthersCreatedEvents(next.showOthers)
  }
  const [searchIds, setSearchIds] = useState<ReadonlySet<string> | null>(null)
  const [searchExtras, setSearchExtras] = useState<EventListItem[]>([])
  const [reloadKey, setReloadKey] = useState(0)
  const [searching, setSearching] = useState(false)
  const [loggedWindows, setLoggedWindows] = useState(1)
  const [unitWindows, setUnitWindows] = useState(1)
  const [mineTab, setMineTab] = useState<MineInboxTab>('pending')
  const canListDelete = scope === 'unit' && canUseEventListDeleteContext(roles)
  const [deleteMenu, setDeleteMenu] = useState<{
    event: EventListItem
    x: number
    y: number
  } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<EventListItem | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [missingKmIds, setMissingKmIds] = useState<string[] | null>(null)
  const [imageEventIds, setImageEventIds] = useState<ReadonlySet<string>>(() => new Set())
  const watchesMissingKm = scope === 'unit' && canSeeMissingKmAlert(roles)
  const missingKmList = watchesMissingKm && missingKmOnly
  const missingKmCount = missingKmIds?.length ?? null
  // In the short list the empty state below carries the way back, so 0 needs no note.
  const showMissingKmNote = missingKmList
    ? missingKmCount !== 0
    : watchesMissingKm && missingKmCount !== null && shouldShowMissingKmAlert(missingKmCount)

  useEffect(() => {
    if (!watchesMissingKm || !user) {
      setMissingKmIds(null)
      return
    }
    // The short list reads these ids itself, together with its rows.
    if (missingKmList) return
    let active = true
    api.fetchEventIdsMissingLeadKm(user.id).then((ids) => {
      if (active) setMissingKmIds(ids)
    })
    return () => {
      active = false
    }
  }, [api, missingKmList, reloadKey, user, watchesMissingKm])

  useEffect(() => {
    if (scope !== 'unit') {
      setImageEventIds(new Set())
      return
    }
    const ids = [...(events ?? []), ...searchExtras].map((event) => event.id)
    if (ids.length === 0) {
      setImageEventIds(new Set())
      return
    }
    let active = true
    void api.fetchEventIdsWithMedia(ids).then((withMedia) => {
      if (active) setImageEventIds(withMedia)
    })
    return () => {
      active = false
    }
  }, [api, scope, events, searchExtras])

  function openDeleteMenu(event: EventListItem, pointer: { x: number; y: number }) {
    setDeleteMenu({ event, ...pointer })
  }

  async function confirmDeleteEvent() {
    if (!confirmDelete) return
    setDeleting(true)
    const result = await api.deleteEvent(confirmDelete.id)
    setDeleting(false)
    if (!result.ok) {
      show(result.error, 'alert')
      return
    }
    setConfirmDelete(null)
    show('האירוע נמחק', 'done')
    setReloadKey((key) => key + 1)
  }

  useEffect(() => {
    let active = true
    setEvents(null)
    setFailed(false)

    const loadMissingKmEvents = async (viewerId: string) => {
      const ids = await api.fetchEventIdsMissingLeadKm(viewerId)
      if (active) setMissingKmIds(ids)
      if (ids === null) throw new Error('missing-km events could not be read')
      return api.fetchEventsByIds(ids)
    }

    const loadList = () =>
      scope === 'mine' && user
        ? api.fetchMyEvents(user.id)
        : rulesQuery
          ? api
              .fetchRuleFilteredEvents(rulesQuery.rules, {
                ...rulesQuery,
                shiftLeadId: createdById,
                limit: UNIT_EVENTS_LIST_LIMIT,
              })
              .then((result) => {
                if (active) setRulesCapped(result.capped)
                return result.events
              })
          : // The card list is the phone's path. It gets the same 200-row cap as
            // the desktop table — an uncapped select pulls every event with its
            // nested responders over the worst connection in the product, and
            // search already queries the full database for older records.
            api.fetchEvents({ limit: UNIT_EVENTS_LIST_LIMIT, shiftLeadId: createdById })

    const load = missingKmList && user ? loadMissingKmEvents(user.id) : loadList()
    load
      .then((rows) => {
        if (active) setEvents(rows)
      })
      .catch(() => {
        if (active) setFailed(true)
      })

    return () => {
      active = false
    }
  }, [api, createdById, missingKmList, scope, user, reloadKey, rulesQuery])

  // האירועים שלי is loaded whole (every open assignment, up to 200 logged), but plates
  // and vehicle types are not in that select, so the same id queries as אירועים
  // answer which of those ids match. Nothing outside the viewer's own list is asked.
  const mineRulesKey = scope === 'mine' && activeRules(rules).length > 0 ? JSON.stringify(activeRules(rules)) : ''
  useEffect(() => {
    if (!mineRulesKey || !events) {
      setMineRuleIds(null)
      setMineRulesError(false)
      return
    }
    let active = true
    setMineRulesError(false)
    // The previous result stays on screen until this one lands, so a change does not flash.
    api
      .fetchRuleMatchingIds(
        JSON.parse(mineRulesKey) as FilterRule[],
        events.map((event) => event.id),
      )
      .then((ids) => {
        if (active) setMineRuleIds(new Set(ids))
      })
      .catch(() => {
        if (active) setMineRulesError(true)
      })
    return () => {
      active = false
    }
  }, [api, events, mineRulesKey, mineRulesRetry])
  const mineRulesPending = mineRulesKey !== '' && mineRuleIds === null && !mineRulesError

  useEffect(() => {
    setLoggedWindows(1)
    setUnitWindows(1)
    setMineTab('pending')
  }, [reloadKey, scope])

  useEffect(() => {
    if (scope !== 'unit') {
      setSearchIds(null)
      setSearchExtras([])
      setSearching(false)
      return
    }

    const trimmed = query.trim()
    // Search is hidden in the short list; the typed text waits for the full one.
    if (!trimmed || missingKmList) {
      setSearchIds(null)
      setSearchExtras([])
      setSearching(false)
      return
    }

    if (!events) return

    setSearchIds(new Set())
    setSearchExtras([])
    setSearching(true)

    let cancelled = false
    const handle = window.setTimeout(() => {
      api
        .searchUnitEventIds(trimmed, { shiftLeadId: createdById })
        .then(async (ids) => {
          const missing = missingSearchEventIds(
            events.map((event) => event.id),
            new Set(ids),
          )
          let extras: EventListItem[] = []
          if (missing.length > 0) {
            try {
              // Under rules, a hit outside the loaded rows must still pass them.
              extras = rulesQuery
                ? (
                    await api.fetchRuleFilteredEvents(rulesQuery.rules, {
                      ...rulesQuery,
                      shiftLeadId: createdById,
                      limit: missing.length,
                      ids: missing,
                    })
                  ).events
                : await api.fetchEventsByIds(missing, { shiftLeadId: createdById })
            } catch {
              if (!cancelled) {
                show('טעינת אירועים ישנים יותר נכשלה. מוצגות תוצאות מהרשימה הנוכחית.', 'alert')
              }
            }
          }
          if (!cancelled) {
            setSearchExtras(extras)
            setSearchIds(new Set(ids))
            setSearching(false)
          }
        })
        .catch(() => {
          if (cancelled) return
          setSearchIds(null)
          setSearchExtras([])
          setSearching(false)
          show('חיפוש האירועים נכשל. נסו שוב.', 'alert')
        })
    }, 250)

    return () => {
      cancelled = true
      window.clearTimeout(handle)
    }
  }, [api, createdById, events, missingKmList, query, rulesQuery, scope, show])

  const stampFor = useMemo(
    () => (event: EventListItem) => {
      const mine = ownParticipation(event, user?.id)
      const ownKm = ownResponderKm(event, user?.id)
      let stamp: StampDescriptor
      if (scope === 'mine') {
        // Shift-born: shared documentation stamp — never סיימת לתעד / lead-KM waiting.
        if (event.origin === 'shift') {
          stamp = shiftBornFillStamp({
            status: event.status,
            police_event_id: event.police_event_id,
            treatment_detail: event.treatment_detail,
            treatment_notes: event.treatment_notes,
            location: event.location,
            road_id: event.road?.name,
            treated_count: event.shared_treated?.length ?? 0,
            is_cancelled: event.is_cancelled,
          })
        } else if (mine === 'done') {
          stamp = mineParticipationStamp(mine, ownKm, {
            missingLeadDetails: mineLeadDetailsMissing(event),
          })
        } else {
          stamp = mineParticipationStamp(mine ?? 'pending', ownKm)
        }
      } else if (event.origin === 'shift') {
        stamp = overlayMissingKmOnDoneStamp(
          shiftBornFillStamp({
            status: event.status,
            police_event_id: event.police_event_id,
            treatment_detail: event.treatment_detail,
            treatment_notes: event.treatment_notes,
            location: event.location,
            road_id: event.road?.name,
            treated_count: event.shared_treated?.length ?? 0,
            is_cancelled: event.is_cancelled,
          }),
          leadFacingMissingKm(event, user?.id),
        )
      } else {
        const leadEntered = leadEnteredAwaitingStamp(event, user?.id)
        stamp = leadEntered
          ? leadEntered
          : overlayMissingKmOnDoneStamp(
              viewerStamp(event.status, mine, ownKm),
              leadFacingMissingKm(event, user?.id),
            )
      }
      return withCancelledAwaitingDocumentation(stamp, event.is_cancelled)
    },
    [scope, user?.id],
  )

  function mineEventIsOpen(event: EventListItem): boolean {
    if (!eventReleasedFromEvent(event)) {
      return false
    }
    if (shiftBornBeforeShiftDate(event, jerusalemToday())) return false
    if (event.origin === 'shift') return mineShiftBornIsOpen(event)
    return mineInboxIsOpen(ownParticipation(event, user?.id), ownResponderKm(event, user?.id))
  }

  const unitWindow = useMemo(() => {
    if (scope !== 'unit' || !events) return null
    if (missingKmList) return { inWindow: events, hasMore: false }
    const source = searchIds === null ? events : mergeEventLists(events, searchExtras)
    return unitListWindow(source, {
      searching: searchIds !== null,
      rulesMode,
      recentWindow: recentList,
      viewerId: user?.id,
      now: new Date(),
      today: jerusalemToday(),
      windowsLoaded: unitWindows,
    })
  }, [events, missingKmList, recentList, rulesMode, scope, searchExtras, searchIds, unitWindows, user?.id])

  const visible = useMemo(() => {
    if (!events) return []

    if (scope === 'unit') {
      if (!unitWindow) return []
      const rows = missingKmList
        ? unitWindow.inWindow
        : filterUnitEventsForList(unitWindow.inWindow, {
            status: filter,
            searchIds,
            query,
            showShiftEvents,
          })
      if (imageEventIds.size === 0) return rows
      return rows.map((event) =>
        imageEventIds.has(event.id) ? { ...event, has_image: true } : event,
      )
    }

    const needle = query.trim()
    const filtered = events.filter((event) => {
      const matchesStatus = filter === 'all' || event.status === filter
      const haystack = [event.police_event_id, event.road?.name, event.location]
        .filter(Boolean)
        .join(' ')
      return matchesStatus && (!needle || textIncludesQuery(haystack, needle))
    })

    // Open assignments first — the responder's list is a to-do list.
    return [...filtered].sort((a, b) => {
      const aOpen = mineEventIsOpen(a) ? 0 : 1
      const bOpen = mineEventIsOpen(b) ? 0 : 1
      return aOpen - bOpen
    })
  }, [events, filter, query, scope, user?.id, searchIds, unitWindow, imageEventIds, missingKmList, showShiftEvents])

  const grouped = useMemo(() => groupByDate(visible), [visible])
  const mineBucket = (event: EventListItem) => {
    // Not yet the crew's to document: neither pending nor logged.
    if (!eventReleasedFromEvent(event) || shiftBornBeforeShiftDate(event, jerusalemToday())) {
      return 'hidden' as const
    }
    return mineEventIsOpen(event) ? ('pending' as const) : ('logged' as const)
  }
  const mineSections = useMemo(() => {
    if (scope !== 'mine' || !events) return null
    return mineFilteredSections(events, {
      status: filter,
      query,
      ruleIds: mineRulesKey && mineRuleIds ? mineRuleIds : null,
      bucket: mineBucket,
      today: jerusalemToday(),
      windowsLoaded: loggedWindows,
    })
  }, [events, filter, loggedWindows, mineRuleIds, mineRulesKey, query, scope, user?.id])
  // Nothing to document or look back on: filters and tabs would only filter an empty list.
  const mineHasNoEvents = useMemo(
    () => scope === 'mine' && !failed && events !== null && events.every((event) => mineBucket(event) === 'hidden'),
    [events, failed, scope, user?.id],
  )
  const mineSearchOnly = mineRulesKey === '' && filter === 'all' && query.trim() !== ''
  const mineLeadOptions = useMemo(
    () => (scope === 'mine' && events ? leadOptionsFromEvents(events) : []),
    [events, scope],
  )
  const loggedVisible = mineSections?.logged ?? []
  const mineFiltered = scope === 'mine' && (mineRulesKey !== '' || filter !== 'all' || query.trim() !== '')
  const openMineCount = useMemo(() => {
    if (scope !== 'mine' || !events) return 0
    return events.filter((event) => mineEventIsOpen(event)).length
  }, [events, scope, user?.id])

  const listBody = failed ? (
    <EmptyState
      icon={<ClipboardList size={40} strokeWidth={1.75} aria-hidden="true" />}
      title="טעינת האירועים נכשלה. בדקו את החיבור ונסו שוב."
      action={
        <Button variant="secondary" onClick={() => setReloadKey((key) => key + 1)}>
          רענון
        </Button>
      }
    />
  ) : !events ? (
    asTable ? (
      <EventRowsSkeleton />
    ) : (
      <EventListSkeleton />
    )
  ) : searching ? (
    <SearchLoadingState />
  ) : scope === 'mine' && mineRulesPending ? (
    <EventListSkeleton />
  ) : scope === 'mine' && mineSections ? (
    mineTab === 'pending' ? (
      mineSections.pending.length === 0 && mineFiltered ? (
        <MineFilteredEmpty
          tab="pending"
          query={mineSearchOnly ? query.trim() : null}
          otherCount={mineSections.logged.length}
          onSwitch={() => setMineTab('logged')}
          onClearSearch={() => changeQuery('')}
          onClearAll={clearAllFilters}
        />
      ) : mineSections.pending.length === 0 ? (
        <EmptyState
          icon={<ClipboardList size={40} strokeWidth={1.75} aria-hidden="true" />}
          title={MINE_PENDING_EMPTY_TITLE}
          caption={MINE_PENDING_EMPTY_CAPTION}
          action={
            mineSections.logged.length > 0 || mineSections.hasMoreLogged ? (
              <Button variant="ghost" onClick={() => setMineTab('logged')}>
                {MINE_PENDING_EMPTY_VIEW_LOGGED}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <EventCards
          events={mineSections.pending}
          stampFor={stampFor}
          onOpen={onOpen}
          onFill={onFill}
          userId={user?.id}
          mode="inbox"
          collapsibleShiftGroups
        />
      )
    ) : (
      <MineLoggedList
        events={loggedVisible}
        caption={mineRulesKey && mineRuleIds ? 'תועדו · לפי הסינון' : `תועדו · ${MINE_LOGGED_WINDOW_DAYS} יום אחרונים`}
        filteredEmpty={
          mineFiltered ? (
            <MineFilteredEmpty
              tab="logged"
              query={mineSearchOnly ? query.trim() : null}
              otherCount={mineSections.pending.length}
              onSwitch={() => setMineTab('pending')}
              onClearSearch={() => changeQuery('')}
              onClearAll={clearAllFilters}
            />
          ) : null
        }
        stampFor={stampFor}
        onOpen={onOpen}
        userId={user?.id}
        hasMore={mineSections.hasMoreLogged}
        onLoadMore={() => setLoggedWindows((windows) => windows + 1)}
      />
    )
  ) : missingKmList && visible.length === 0 ? (
    <EmptyState
      icon={<ClipboardList size={40} strokeWidth={1.75} aria-hidden="true" />}
      title={MISSING_KM_LIST_EMPTY_TITLE}
      action={
        <Button variant="secondary" onClick={() => onMissingKmOnlyChange?.(false)}>
          חזרה לכל האירועים
        </Button>
      }
    />
  ) : visible.length === 0 ? (
    <ListEmptyState
      filtered={filter !== 'all' || query.trim() !== ''}
      rulesFiltered={rulesMode}
      recentHoursEmpty={
        scope === 'unit' &&
        recentList &&
        searchIds === null &&
        (events?.length ?? 0) > 0 &&
        (unitWindow?.inWindow.length ?? 0) === 0
      }
      recentWindowEmpty={
        scope === 'unit' &&
        unitWindow != null &&
        unitWindow.inWindow.length === 0 &&
        unitWindow.hasMore
      }
      canCreate={canCreate && Boolean(onCreate)}
      onCreate={onCreate}
      onClear={clearAllFilters}
      onShowOlder={() => {
        setShowOlderEvents(true)
        writeShowOlderUnitEvents(true)
      }}
      onLoadMore={() => setUnitWindows((windows) => windows + 1)}
    />
  ) : asTable ? (
    <UnitTableList
      scope={scope}
      visible={visible}
      viewerId={user?.id}
      onOpen={onOpen}
      onContextDelete={canListDelete ? openDeleteMenu : undefined}
      hasMore={scope === 'unit' && Boolean(unitWindow?.hasMore)}
      onLoadMore={() => setUnitWindows((windows) => windows + 1)}
    />
  ) : (
    <UnitCardList
      scope={scope}
      visible={visible}
      grouped={grouped}
      stampFor={stampFor}
      viewerId={user?.id}
      onOpen={onOpen}
      onContextDelete={canListDelete ? openDeleteMenu : undefined}
      hasMore={scope === 'unit' && Boolean(unitWindow?.hasMore)}
      onLoadMore={() => setUnitWindows((windows) => windows + 1)}
    />
  )

  return (
    <div className={asTable ? 'page--wide' : undefined}>
      {scope === 'mine' ? (
        // One document header on every width. The record surface gets a title and
        // a ledger line, not a greeting and a counter tile — 01-identity.md.
        <header className="mine-head">
          <h1 className="t-title">האירועים שלי</h1>
          <Ledger>
            <LedgerRow
              label={MINE_PENDING_TAB_LABEL}
              value={
                events === null ? null : (
                  <span className="t-num-lg">{openMineCount}</span>
                )
              }
            />
          </Ledger>
          {shouldShowIncompleteFuelNotice(openMineCount) ? (
            <p className="t-caption text-muted mine-head__notice" role="note">
              {INCOMPLETE_FUEL_REFUND_NOTICE}
            </p>
          ) : null}
        </header>
      ) : (
        <div className="page-head">
          <div className="page-head__intro">
            <h1 className="t-title">אירועים</h1>
            <p className="t-caption text-muted events-page__hint">
              {missingKmList
                ? MISSING_KM_LIST_HINT
                : rulesMode
                  ? rulesCapped
                    ? RULES_CAPPED_HINT
                    : RULES_HINT
                  : query.trim()
                    ? SEARCH_ALL_DATES_HINT
                    : recentList
                      ? SHIFT_LEAD_EVENTS_RECENT_HINT
                      : unitEventsListHint(UNIT_EVENTS_WINDOW_DAYS)}
            </p>
          </div>
          {canCreate && onCreate ? (
            <div className="page-head__actions">
              <NewEventButtonShell>
                <Button
                  className="events-page__create"
                  onClick={onCreate}
                  icon={<Plus size={20} strokeWidth={1.75} aria-hidden="true" />}
                >
                  אירוע חדש
                </Button>
              </NewEventButtonShell>
            </div>
          ) : null}
        </div>
      )}

      {showMissingKmNote ? (
        <MissingKmNote
          count={missingKmCount}
          listOpen={missingKmList}
          onToggle={() => onMissingKmOnlyChange?.(!missingKmList)}
        />
      ) : null}

      {mineHasNoEvents ? (
        <EmptyState
          icon={<ClipboardList size={40} strokeWidth={1.75} aria-hidden="true" />}
          title={MINE_PENDING_EMPTY_TITLE}
          caption={MINE_PENDING_EMPTY_CAPTION}
        />
      ) : missingKmList ? (
        <div className="efilters">{listBody}</div>
      ) : (
      <EventFilters
          key={scope}
          scope={scope}
          view={view}
          onViewChange={applyView}
          query={query}
          onQueryChange={changeQuery}
          shiftLeadList={scope === 'unit' && shouldApplyShiftLeadRecentWindow(roles)}
          showOthersControl={scope === 'unit' && showOthersControl}
          defaultCaption={
            scope === 'mine'
              ? MINE_DEFAULT_CAPTION
              : shouldApplyShiftLeadRecentWindow(roles)
                ? SHIFT_LEAD_EVENTS_RECENT_HINT
                : unitEventsListHint(UNIT_EVENTS_WINDOW_DAYS)
          }
          userId={user?.id}
          api={api}
          resetKey={filtersResetKey}
          resultCount={
            !events || failed || searching || mineRulesPending
              ? null
              : scope === 'mine'
                ? mineTab === 'pending'
                  ? (mineSections?.pending.length ?? 0)
                  : loggedVisible.length
                : visible.length
          }
          asCard={scope === 'unit' && asTable}
          leadFallback={mineLeadOptions}
          viewerRoles={roles}
          rulesError={
            scope === 'mine' && mineRulesError
              ? { onRetry: () => setMineRulesRetry((count) => count + 1) }
              : null
          }
        >
          {scope === 'mine' ? (
            <MineInboxTabs
              tab={mineTab}
              pendingCount={mineFiltered && mineSections ? mineSections.pending.length : openMineCount}
              loggedCount={mineFiltered && mineSections ? mineSections.logged.length : null}
              onChange={setMineTab}
            />
          ) : null}
          {listBody}
        </EventFilters>
      )}


      {canListDelete ? (
        <>
          <PointerContextMenu
            open={Boolean(deleteMenu)}
            pointer={deleteMenu}
            label="פעולות אירוע"
            onClose={() => setDeleteMenu(null)}
            items={
              deleteMenu
                ? [
                    {
                      label: 'מחיקה',
                      danger: true,
                      onSelect: () => setConfirmDelete(deleteMenu.event),
                    },
                  ]
                : []
            }
          />
          <AlertDialog
            open={Boolean(confirmDelete)}
            status="danger"
            title={eventDeleteConfirmTitle(confirmDelete?.police_event_id)}
            busy={deleting}
            onClose={() => !deleting && setConfirmDelete(null)}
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
                <Button
                  variant="secondary"
                  disabled={deleting}
                  onClick={() => setConfirmDelete(null)}
                >
                  ביטול
                </Button>
              </>
            }
          >
            <p className="t-body">
              {eventDeleteConfirmBody(confirmDelete?.responders.length ?? 0)}
            </p>
          </AlertDialog>
        </>
      ) : null}
    </div>
  )
}

function SearchLoadingState() {
  return (
    <div aria-busy="true" aria-live="polite">
      <EmptyState
        icon={<Search size={40} strokeWidth={1.75} aria-hidden="true" />}
        title="טוען אירועים…"
      />
    </div>
  )
}

function ListEmptyState({
  filtered,
  rulesFiltered = false,
  recentHoursEmpty = false,
  recentWindowEmpty = false,
  canCreate,
  onCreate,
  onClear,
  onShowOlder,
  onLoadMore,
}: {
  filtered: boolean
  rulesFiltered?: boolean
  recentHoursEmpty?: boolean
  recentWindowEmpty?: boolean
  canCreate: boolean
  onCreate?: () => void
  onClear: () => void
  onShowOlder?: () => void
  onLoadMore?: () => void
}) {
  if (recentHoursEmpty) {
    return (
      <EmptyState
        icon={<ClipboardList size={40} strokeWidth={1.75} aria-hidden="true" />}
        title={SHIFT_LEAD_EVENTS_RECENT_EMPTY_TITLE}
        action={
          onShowOlder ? (
            <Button variant="secondary" onClick={onShowOlder}>
              {SHOW_OLDER_UNIT_EVENTS_LABEL}
            </Button>
          ) : undefined
        }
      />
    )
  }

  if (recentWindowEmpty) {
    return (
      <EmptyState
        icon={<ClipboardList size={40} strokeWidth={1.75} aria-hidden="true" />}
        title={UNIT_EVENTS_RECENT_EMPTY_TITLE}
        action={
          onLoadMore ? (
            <Button variant="secondary" onClick={onLoadMore}>
              {UNIT_EVENTS_LOAD_MORE_LABEL}
            </Button>
          ) : undefined
        }
      />
    )
  }

  if (rulesFiltered) {
    return (
      <EmptyState
        icon={<ClipboardList size={40} strokeWidth={1.75} aria-hidden="true" />}
        title="אין אירועים שתואמים לסינון"
        caption="הסירו תנאי או בחרו תצוגה אחרת."
        action={
          <Button variant="ghost" onClick={onClear}>
            ניקוי סינון
          </Button>
        }
      />
    )
  }

  if (filtered) {
    return (
      <EmptyState
        icon={<ClipboardList size={40} strokeWidth={1.75} aria-hidden="true" />}
        title="לא נמצאו אירועים העונים לסינון"
        action={
          <Button variant="ghost" onClick={onClear}>
            ניקוי סינון
          </Button>
        }
      />
    )
  }

  return (
    <EmptyState
      icon={<ClipboardList size={40} strokeWidth={1.75} aria-hidden="true" />}
      title="אין אירועים להצגה"
      caption="אירוע חדש יופיע כאן ברגע שייווצר."
      action={
        canCreate && onCreate ? (
          <NewEventButtonShell>
            <Button onClick={onCreate} icon={<Plus size={20} strokeWidth={1.75} />}>
              אירוע חדש
            </Button>
          </NewEventButtonShell>
        ) : undefined
      }
    />
  )
}

/**
 * A tab narrowed to nothing. A search alone names the search; status or rules point at
 * the filters. When the other tab has matches, it says how many and switches there.
 */
function MineFilteredEmpty({
  tab,
  query,
  otherCount,
  onSwitch,
  onClearSearch,
  onClearAll,
}: {
  tab: MineInboxTab
  /** The search text when it is the only filter; null when status or rules apply. */
  query: string | null
  otherCount: number
  onSwitch: () => void
  onClearSearch: () => void
  onClearAll: () => void
}) {
  const otherLabel = tab === 'pending' ? 'בתועדו' : 'בממתינים לתיעוד'
  const title = query
    ? tab === 'pending'
      ? `אין אירועים שממתינים לתיעוד התואמים ל־“${query}”`
      : mineLoggedNoResultsTitle(query)
    : 'אין אירועים שתואמים לסינון'
  return (
    <EmptyState
      icon={<ClipboardList size={40} strokeWidth={1.75} aria-hidden="true" />}
      title={title}
      caption={
        otherCount > 0
          ? otherCount === 1
            ? `יש תוצאה אחת ${otherLabel}.`
            : `יש ${otherCount} תוצאות ${otherLabel}.`
          : query
            ? undefined
            : 'הסירו תנאי או בחרו תצוגה אחרת.'
      }
      action={
        otherCount > 0 ? (
          <Button variant="secondary" onClick={onSwitch}>
            {tab === 'pending' ? 'מעבר לתועדו' : 'מעבר לממתינים לתיעוד'}
          </Button>
        ) : (
          <Button variant="ghost" onClick={query ? onClearSearch : onClearAll}>
            {query ? 'ניקוי חיפוש' : 'ניקוי סינון'}
          </Button>
        )
      }
    />
  )
}

function MineLoggedList({
  events,
  caption,
  filteredEmpty,
  stampFor,
  onOpen,
  userId,
  hasMore,
  onLoadMore,
}: {
  events: EventListItem[]
  /** Names the window actually shown (30 days, or whatever the filters chose). */
  caption: string
  /** The empty state while status, search or rules narrow the list; null when none do. */
  filteredEmpty: ReactNode
  stampFor: (event: EventListItem) => StampDescriptor
  onOpen: (eventId: string) => void
  userId?: string
  hasMore: boolean
  onLoadMore: () => void
}) {
  const freezeViewer = useFreezeViewer()
  return (
    <div className="stack-4">
      <p className="t-caption text-muted mine-logged-caption">{caption}</p>
      {events.length === 0 && filteredEmpty ? (
        filteredEmpty
      ) : events.length === 0 ? (
        <EmptyState
          icon={<ClipboardList size={40} strokeWidth={1.75} aria-hidden="true" />}
          title={MINE_LOGGED_EMPTY_TITLE}
        />
      ) : (
        <ul className="list-rows">
          {events.map((event) => {
            const stamp = stampFor(event)
            return (
              <MineLoggedEventRow
                key={event.id}
                event={event}
                stamp={stamp}
                viewer={freezeViewer}
                leadKmNote={leadKmPendingNote(
                  ownParticipation(event, userId),
                  ownResponderKm(event, userId),
                  event.origin,
                  mineLeadDetailsMissing(event),
                )}
                stampTip={unitPartialStampTip(event, stamp, userId)}
                onOpen={onOpen}
              />
            )
          })}
        </ul>
      )}
      {hasMore ? (
        <Button variant="secondary" block onClick={onLoadMore}>
          {`הצג ${MINE_LOGGED_WINDOW_DAYS} יום נוספים`}
        </Button>
      ) : null}
    </div>
  )
}

/** Shift-born events open the crew's shared report, so their CTA names that. */
function mineFillLabel(
  event: EventListItem,
  mineStatus: ParticipationStatus | null,
  userId?: string,
): string | null {
  if (!mineStatus) return null
  if (event.origin === 'shift') {
    return shiftBornFillCtaLabel({
      status: event.status,
      police_event_id: event.police_event_id,
      treatment_detail: event.treatment_detail,
      treatment_notes: event.treatment_notes,
      location: event.location,
      road_id: event.road?.name,
      treated_count: event.shared_treated?.length ?? 0,
      is_cancelled: event.is_cancelled,
    })
  }
  const mine = event.responders.find((row) => row.responder_id === userId)
  return mineFillCtaLabel(mineStatus, {
    finalizedAt: mine?.finalized_at ?? null,
    eventCancelled: event.is_cancelled,
  })
}

function EventCards({
  events,
  stampFor,
  onOpen,
  onFill,
  userId,
  collapsibleShiftGroups = false,
  mode = 'default',
  onContextDelete,
}: {
  events: EventListItem[]
  stampFor: (event: EventListItem) => StampDescriptor
  onOpen: (eventId: string) => void
  onFill?: (eventId: string) => void
  userId?: string
  collapsibleShiftGroups?: boolean
  mode?: 'default' | 'inbox'
  onContextDelete?: (event: EventListItem, pointer: { x: number; y: number }) => void
}) {
  const freezeViewer = useFreezeViewer()
  const blocks = groupMineEventCards(events)
  return (
    <ul className="stack-3">
      {blocks.map((block) => {
        if (block.kind === 'shift') {
          const groupedCards = block.events.map((event) => {
            const mineStatus = userId ? ownParticipation(event, userId) : null
            const fillLabel = mineFillLabel(event, mineStatus, userId)
            return (
              <EventCard
                key={event.id}
                event={event}
                stamp={stampFor(event)}
                viewer={freezeViewer}
                leadKmNote={leadKmPendingNote(
                  mineStatus,
                  ownResponderKm(event, userId),
                  event.origin,
                  mineLeadDetailsMissing(event),
                )}
                stampTip={unitPartialStampTip(event, stampFor(event), userId)}
                onOpen={onOpen}
                onFill={fillLabel && onFill ? onFill : undefined}
                fillLabel={fillLabel ?? undefined}
                mode={mode}
                overdue={
                  mode === 'inbox' &&
                  isMineFillOverdue({
                    isCancelled: event.is_cancelled,
                    participationStatus: mineStatus,
                    fillCompletableAt: ownFillCompletableAt(event, userId),
                  })
                }
                onContextDelete={onContextDelete}
              />
            )
          })
          if (collapsibleShiftGroups) {
            const pendingCount = block.events.length
            return (
              <MineShiftEventGroup
                key={block.key}
                title={block.title}
                caption={
                  mode === 'inbox'
                    ? shiftGroupPendingCaption(pendingCount)
                    : `${pendingCount} אירועים`
                }
                defaultOpen={shiftGroupShouldStartOpen(pendingCount)}
              >
                {groupedCards}
              </MineShiftEventGroup>
            )
          }
          return (
            <li key={block.key} className="stack-3">
              <p className="t-label text-secondary">{block.title}</p>
              <ul className="stack-3">{groupedCards}</ul>
            </li>
          )
        }
        const event = block.event
        const mineStatus = userId ? ownParticipation(event, userId) : null
        const fillLabel = mineFillLabel(event, mineStatus, userId)
        return (
          <EventCard
            key={event.id}
            event={event}
            stamp={stampFor(event)}
            viewer={freezeViewer}
            leadKmNote={leadKmPendingNote(
              mineStatus,
              ownResponderKm(event, userId),
              event.origin,
              mineLeadDetailsMissing(event),
            )}
            stampTip={unitPartialStampTip(event, stampFor(event), userId)}
            onOpen={onOpen}
            onFill={fillLabel && onFill ? onFill : undefined}
            fillLabel={fillLabel ?? undefined}
            mode={mode}
            overdue={
              mode === 'inbox' &&
              isMineFillOverdue({
                isCancelled: event.is_cancelled,
                participationStatus: mineStatus,
                fillCompletableAt: ownFillCompletableAt(event, userId),
              })
            }
            onContextDelete={onContextDelete}
          />
        )
      })}
    </ul>
  )
}

function UnitTableList({
  scope,
  visible,
  viewerId,
  onOpen,
  onContextDelete,
  hasMore,
  onLoadMore,
}: {
  scope: 'unit' | 'mine'
  visible: EventListItem[]
  viewerId?: string
  onOpen: (eventId: string) => void
  onContextDelete?: (event: EventListItem, pointer: { x: number; y: number }) => void
  hasMore: boolean
  onLoadMore: () => void
}) {
  const freezeViewer = useFreezeViewer()
  const { incomplete, rest } =
    scope === 'unit'
      ? partitionIncompleteEventsForViewer(visible, viewerId)
      : { incomplete: [], rest: visible }

  return (
    <div className="stack-4">
      {incomplete.length > 0 ? (
        <EventsTable
          caption="דורשים השלמת פרטים"
          events={incomplete}
          onOpen={onOpen}
          viewer={freezeViewer}
          viewerId={viewerId}
          onContextDelete={onContextDelete}
          incompleteNoticeFor={(event) => {
            const labels = incompleteLeadNoticeLabels(event, viewerId)
            return {
              fields: labels,
              spoken: labels.length > 0 ? `חסרים: ${labels.join(' · ')}` : '',
            }
          }}
        />
      ) : null}
      {rest.length > 0 ? (
        <EventsTable
          events={rest}
          onOpen={onOpen}
          viewer={freezeViewer}
          viewerId={viewerId}
          onContextDelete={onContextDelete}
        />
      ) : null}
      {hasMore ? (
        <Button variant="secondary" block onClick={onLoadMore}>
          {UNIT_EVENTS_LOAD_MORE_LABEL}
        </Button>
      ) : null}
    </div>
  )
}

function UnitCardList({
  scope,
  visible,
  grouped,
  stampFor,
  viewerId,
  onOpen,
  onContextDelete,
  hasMore,
  onLoadMore,
}: {
  scope: 'unit' | 'mine'
  visible: EventListItem[]
  grouped: [string, EventListItem[]][]
  stampFor: (event: EventListItem) => StampDescriptor
  viewerId?: string
  onOpen: (eventId: string) => void
  onContextDelete?: (event: EventListItem, pointer: { x: number; y: number }) => void
  hasMore: boolean
  onLoadMore: () => void
}) {
  const freezeViewer = useFreezeViewer()
  const { incomplete: incompleteEvents } =
    scope === 'unit'
      ? partitionIncompleteEventsForViewer(visible, viewerId)
      : { incomplete: [] }
  const incompleteIds = new Set(incompleteEvents.map((e) => e.id))
  const restGrouped =
    scope === 'unit' && incompleteEvents.length > 0
      ? grouped.map(([day, items]) => [day, items.filter((e) => !incompleteIds.has(e.id))] as [string, EventListItem[]]).filter(([, items]) => items.length > 0)
      : grouped

  return (
    <div className="stack-4">
      {incompleteEvents.length > 0 ? (
        <section className="events-incomplete-section">
          <h2 className="events-incomplete-heading">דורשים השלמת פרטים</h2>
          <ul className="stack-3">
            {incompleteEvents.map((event) => {
              const labels = incompleteLeadNoticeLabels(event, viewerId)
              return (
                <EventCard
                  key={event.id}
                  event={event}
                  stamp={stampFor(event)}
                  viewer={freezeViewer}
                  stampTip={unitPartialStampTip(event, stampFor(event), viewerId)}
                  onOpen={onOpen}
                  onContextDelete={onContextDelete}
                  incompleteFields={labels}
                  incompleteSpoken={labels.length > 0 ? `חסרים: ${labels.join(' · ')}` : ''}
                />
              )
            })}
          </ul>
        </section>
      ) : null}
      <DateGroups>
        {restGrouped.map(([day, items]) => (
          <DateGroup key={day} heading={formatDayHeading(day)}>
            <EventCards
              events={items}
              stampFor={stampFor}
              onOpen={onOpen}
              onContextDelete={onContextDelete}
            />
          </DateGroup>
        ))}
      </DateGroups>
      {hasMore ? (
        <Button variant="secondary" block onClick={onLoadMore}>
          {UNIT_EVENTS_LOAD_MORE_LABEL}
        </Button>
      ) : null}
    </div>
  )
}

function mineLeadDetailsMissing(event: EventListItem): boolean {
  return event.origin !== 'shift' && eventMissingLeadDoneDetails(event.ended_at)
}

function unitPartialStampTip(
  event: EventListItem,
  stamp: StampDescriptor,
  viewerId: string | null | undefined,
): string | null {
  if (stamp.label !== 'תועד חלקית' && stamp.label !== LEAD_ENTERED_LABEL) return null
  return partialStampHoverText(event, viewerId)
}

function groupByDate(events: EventListItem[]): [string, EventListItem[]][] {
  const groups = new Map<string, EventListItem[]>()
  for (const event of events) {
    const bucket = groups.get(event.event_date) ?? []
    bucket.push(event)
    groups.set(event.event_date, bucket)
  }
  return [...groups.entries()].sort(([a], [b]) => b.localeCompare(a))
}
