// Sample data for the event filter stories. All text in Hebrew, nothing reaches the network.
import type { EventFiltersApi } from '../../components/events/EventFilters'
import type { EventListView } from '../../lib/eventFilters'
import { DEFAULT_EVENT_LIST_VIEW } from '../../lib/eventFilters'
import type { FilterLookups } from '../../lib/eventFiltersApi'
import type { EventFilterPreset } from '../../lib/eventFilterPresets'

export const SAMPLE_FILTER_LOOKUPS: FilterLookups = {
  shiftLeads: [
    { id: 'story-lead-dana', label: 'דנה לוי · שלום 5' },
    { id: 'story-lead-yossi', label: 'יוסי מזרחי · שלום 7' },
  ],
  vehicleKinds: [
    { id: 'story-kind-private', label: 'רכב פרטי' },
    { id: 'story-kind-truck', label: 'משאית' },
    { id: 'story-kind-motorcycle', label: 'אופנוע' },
  ],
}

export const SAMPLE_PRESETS: EventFilterPreset[] = [
  {
    id: 'story-preset-open',
    name: 'אירועים פתוחים',
    view: { ...DEFAULT_EVENT_LIST_VIEW, status: 'in_progress' },
  },
]

/** A view with a status, a period toggle and two rule pills, so the active pills show. */
export const ACTIVE_FILTERS_VIEW: EventListView = {
  status: 'partial',
  showShiftEvents: true,
  showOlder: false,
  showOthers: false,
  rules: [
    { field: 'shift_lead', op: 'any_of', value: ['story-lead-dana'] },
    { field: 'vehicle_kind', op: 'any_of', value: ['story-kind-truck', 'story-kind-motorcycle'] },
    { field: 'event_id', op: 'contains', value: '2026118' },
  ],
}

function neverReachesNetwork<T>(value: T): Promise<T> {
  return Promise.resolve(value)
}

/** Reads answer with the sample lists; saving and deleting views fail the way an offline write does. */
export const OFFLINE_FILTERS_API: EventFiltersApi = {
  fetchFilterLookups: () => neverReachesNetwork(SAMPLE_FILTER_LOOKUPS),
  listPresets: () => neverReachesNetwork(SAMPLE_PRESETS),
  savePreset: () => Promise.reject(new Error('שמירה לא זמינה בספר הסיפורים')),
  deletePreset: () => Promise.reject(new Error('מחיקה לא זמינה בספר הסיפורים')),
}

/** The lookups never arrive, to see the loading state of the shift-lead and vehicle lists. */
export const PENDING_LOOKUPS_API: EventFiltersApi = {
  ...OFFLINE_FILTERS_API,
  fetchFilterLookups: () => new Promise<FilterLookups>(() => undefined),
}

/** The lookups fail, to see the error state of the shift-lead and vehicle lists. */
export const FAILING_LOOKUPS_API: EventFiltersApi = {
  ...OFFLINE_FILTERS_API,
  fetchFilterLookups: () => Promise.reject(new Error('טעינת הרשימות נכשלה')),
}
