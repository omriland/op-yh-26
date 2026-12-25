import type { SmartSearchFilter } from '../../../supabase/functions/_shared/smartSearchFilter.ts'

const EVENT_ONLY_KEYS = [
  'date_from',
  'date_to',
  'road',
  'event_type',
  'district',
  'plate',
  'status',
  'location_text',
  'vehicle_text',
  'police_event_id',
  'damaged',
  'damage_location',
  'include_cancelled',
  'conditions',
] as const satisfies readonly (keyof SmartSearchFilter)[]

/** A detail only events have. The search ignores it when it lists people. */
export function describesEvents(filter: SmartSearchFilter): boolean {
  return filter.source === 'archive' || EVENT_ONLY_KEYS.some((key) => filter[key] !== undefined)
}

/** Adds an event detail. A search for people alone opens up to events, or the detail would do nothing. */
export function withEventDetail(filter: SmartSearchFilter, detail: Partial<SmartSearchFilter>): SmartSearchFilter {
  return { ...filter, ...detail, entity: filter.entity === 'people' ? 'both' : filter.entity }
}

/** The road as it is stored: people also type it the way the app shows it, "כביש 6". */
export function roadFromInput(value: string): string {
  return value.trim().replace(/^כביש(?:\s+|(?=\d))/, '').trim()
}
