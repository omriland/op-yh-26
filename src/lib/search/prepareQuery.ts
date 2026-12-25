import type { SmartSearchFilter } from '../../../supabase/functions/_shared/smartSearchFilter.ts'
import type * as smartSearchApi from '../smartSearchApi'
import type { Interpretation } from '../smartSearchApi'
import { resolvePersonInFilter, type PersonAmbiguity } from './personResolution'
import type { RulesVocab } from './searchRules'
import { filterForRole, startsInArchive, type DroppedKey, type SearchRole } from './searchRole'

/** The data boundary of the search UI. The dev harness passes a stub; the app uses the real module. */
export type SearchApi = Pick<
  typeof smartSearchApi,
  | 'interpretQuery'
  | 'runSearch'
  | 'suggest'
  | 'suggestArchive'
  | 'resolvePeople'
  | 'fetchSearchVocab'
  | 'reportCounts'
  | 'reportChipRemoved'
  | 'fetchFirstNewEventDate'
>

/** A query turned into the filter this role runs, before any rows are read. */
export type PreparedQuery = {
  query: string
  interpretation: Interpretation
  filter: SmartSearchFilter
  ambiguity: PersonAmbiguity | null
  dropped: DroppedKey[]
}

export async function prepareQuery(
  query: string,
  options: { role: SearchRole; vocab: RulesVocab; forceModel?: boolean },
  api: SearchApi,
): Promise<PreparedQuery> {
  const interpretation = await api.interpretQuery(query, options)
  const asked = interpretation.filter
  const roled = filterForRole(startsInArchive(asked, options.role) ? { ...asked, source: 'archive' } : asked, options.role)
  const { filter, ambiguity } = await resolvePersonInFilter(roled.filter, options.role, (name) =>
    api.resolvePeople(name, options.role),
  )
  return { query, interpretation, filter, ambiguity, dropped: roled.dropped }
}

/** A counting question becomes a search; a request for an export stays one. */
function asSearch(filter: SmartSearchFilter): SmartSearchFilter {
  return filter.intent === 'unsupported_question' ? { ...filter, intent: 'find' } : filter
}

/**
 * A filter the person changed by hand. A new name is matched to people again, and the
 * choice between several people goes away with the name it belonged to. A counting
 * question becomes a search, since the person is now choosing what to find.
 */
export async function editPreparedQuery(
  prepared: PreparedQuery,
  next: SmartSearchFilter,
  role: SearchRole,
  api: Pick<SearchApi, 'resolvePeople'>,
): Promise<PreparedQuery> {
  const roled = filterForRole(asSearch(next), role)
  const interpretation: Interpretation = {
    ...prepared.interpretation,
    filter: asSearch(prepared.interpretation.filter),
  }
  const picked = (roled.filter.person_ids?.length ?? 0) > 0
  if (picked) return { ...prepared, interpretation, filter: roled.filter, dropped: roled.dropped }
  const { filter, ambiguity } = await resolvePersonInFilter(roled.filter, role, (name) => api.resolvePeople(name, role))
  return { ...prepared, interpretation, filter, ambiguity, dropped: roled.dropped }
}

/** The panel parsed a sentence; the results page picks it up instead of parsing again. */
let handoff: PreparedQuery | null = null

export function handOffPrepared(prepared: PreparedQuery): void {
  handoff = prepared
}

export function takePrepared(query: string): PreparedQuery | null {
  const taken = handoff && handoff.query === query ? handoff : null
  handoff = null
  return taken
}

/** Text whose suggestions were expanded to the old site, so its full results open expanded too. */
let expandedQuery: string | null = null

export function handOffExpansion(query: string): void {
  expandedQuery = query.trim()
}

/** Single use, like the handed-off query. */
export function takeExpansion(query: string): boolean {
  const isExpanded = expandedQuery !== null && expandedQuery === query.trim()
  expandedQuery = null
  return isExpanded
}
