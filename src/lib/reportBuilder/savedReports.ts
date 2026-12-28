import { validateReportData } from '../../../supabase/functions/_shared/reportQueries'
import type { ReportFilter, ReportVocab } from '../../../supabase/functions/_shared/reportQueries'
import { supabase } from '../supabase'
import type { MissingQuery, Report } from './report'
import { ReportError } from './reportError'
import { isNumberText, numbersIn } from './strangeNumbers'

export type Manager = { id: string; name: string }
export type Sharing = { withAll: boolean; managerIds: string[] }
/** One card on the home screen. */
export type SavedReport = {
  id: string
  title: string
  kind: 'table' | 'flexible'
  ownerId: string
  ownerName: string
  isMine: boolean
  /** The owner is no longer a manager. Whoever still sees the report may delete it. */
  isAbandoned: boolean
  /** Whom it is shared with. The people are known to the owner only. */
  sharing: Sharing
  updatedAt: string
}
export type SavedRow = { title: string; data: unknown; page: string }

const NOT_READ = 'הדוחות השמורים לא נטענו. נסו שוב.'
const NOT_SAVED = 'הדוח לא נשמר. הוא עדיין פתוח, ואפשר לנסות שוב.'
const GONE = 'הדוח השמור נמחק בינתיים. כדי לשמור את מה שפתוח כאן כדוח חדש, לחצו שוב על שמירה.'
const NOT_SHARED = 'השיתוף לא הושלם. בדקו עם מי הדוח משותף ונסו שוב.'
const NOT_DELETED = 'הדוח לא נמחק. נסו שוב.'
const NAMELESS = 'ללא שם'

// ---- What is written ----

/** The page and the queries, never the numbers and never the manager's words: only numbers from them may be on the page. */
export function savedRow({ data, page, asked, missing }: Report): SavedRow {
  const askedNumbers = [...new Set(numbersIn(asked.join(' ')))]
  return { title: data.title, data: { ...data, askedNumbers, ...(missing?.length ? { missing } : {}) }, page }
}

type Fields = Record<string, unknown>
const asFields = (raw: unknown): Fields => (raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Fields) : {})
const asList = (raw: unknown): unknown[] => (Array.isArray(raw) ? raw : [])

/** Whether the check of new reports would change or refuse this part of a saved one. */
const isRefused = (part: Fields, vocab: ReportVocab) => validateReportData(part, vocab).problems.length > 0

type ReportScope = { dates?: Fields; filters?: unknown }
/** A query that is put aside takes along what it got from the report and the report no longer has. */
function asMissing(raw: unknown, { dates, filters }: ReportScope = {}): MissingQuery[] {
  const query = asFields(raw)
  const { id, label } = query
  if (typeof id !== 'string') return []
  const hasOwnDates = Boolean(query.period || query.from || query.to)
  const allFilters = Array.isArray(filters) ? [...filters, ...asList(query.filters)] : (filters ?? query.filters)
  const whole = { ...(hasOwnDates ? {} : dates), ...query, ...(allFilters === undefined ? {} : { filters: allFilters }) }
  return [{ id, label: typeof label === 'string' && label ? label : id, query: whole }]
}

const onceEach = <Item extends { id: string }>(items: Item[]) =>
  items.filter(({ id }, place) => items.findIndex((item) => item.id === id) === place)

/**
 * A saved report is checked again, because the system may have changed since. A query that would now
 * count something else is put aside whole in `missing`: the page reads numbers by their place, and
 * half a query would put one number under the name of another.
 */
export function reportFromSaved({ title, data: saved, page }: SavedRow, vocab: ReportVocab): Report {
  const raw = asFields(saved)
  const { queries: rawQueries, missing: rawMissing, askedNumbers, ...rest } = raw
  const { period, from, to, filters } = raw
  const dates = { period, from, to }
  const lost: ReportScope = {
    ...(isRefused(dates, vocab) ? { dates } : {}),
    ...(isRefused({ filters }, vocab) ? { filters } : {}),
  }
  const isWholeRefused = 'dates' in lost || 'filters' in lost
  const { data } = validateReportData({ ...rest, title }, vocab)

  // What was put aside before is tried again: the system may know it by now.
  const candidates = [...asList(rawQueries), ...asList(rawMissing).map((aside) => asFields(aside).query ?? aside)]
  const isGood = (query: unknown) => !isWholeRefused && !isRefused({ queries: [query] }, vocab)
  const queries = onceEach(candidates.filter(isGood).flatMap((query) => validateReportData({ queries: [query] }, vocab).data.queries))
  const refused = candidates.filter((query) => !isGood(query)).flatMap((query) => asMissing(query, lost))
  const missing = onceEach(refused).filter(({ id }) => !queries.some((query) => query.id === id))
  const asked = asList(askedNumbers).filter((value): value is string => typeof value === 'string' && isNumberText(value))
  return { data: { ...data, queries }, page, asked, ...(missing.length > 0 ? { missing } : {}) }
}

/** Without the queries that filter by a name nobody has now, so the rest of a saved report still opens. */
export function withoutName(report: Report, name: string): Report {
  const { data, missing = [] } = report
  const isAboutName = ({ values }: ReportFilter) => values.includes(name)
  const isWholeAboutName = data.filters.some(isAboutName)
  const gone = data.queries.filter(({ filters }) => isWholeAboutName || filters.some(isAboutName))
  const lost = isWholeAboutName ? { filters: data.filters } : {}
  return {
    ...report,
    data: { ...data, filters: isWholeAboutName ? [] : data.filters, queries: data.queries.filter((query) => !gone.includes(query)) },
    missing: [...missing.map(({ query }) => query), ...gone].flatMap((query) => asMissing(query, lost)),
  }
}

// ---- The database ----

type Answer<Row> = { data: Row | null; error: unknown }
/** The rows of an answer, or an error in the manager's words. */
function rowsOf<Row>({ data, error }: Answer<Row>, problem: string): Row {
  if (error || data === null) throw new ReportError(problem)
  return data
}

type Profile = { id: string; full_name: string | null; callsign: string | null }
const nameOf = (profile: Profile | undefined) => profile?.full_name || profile?.callsign || NAMELESS

async function readNames(ids: string[]): Promise<Map<string, Profile>> {
  if (ids.length === 0) return new Map()
  const profiles = rowsOf(await supabase.from('profiles').select('id, full_name, callsign').in('id', ids), NOT_READ) as Profile[]
  return new Map(profiles.map((profile) => [profile.id, profile]))
}

async function readManagerIds(): Promise<string[]> {
  const people = rowsOf(await supabase.rpc('report_people_roles'), NOT_READ) as { user_id: string; role: string }[]
  return people.filter(({ role }) => role === 'admin').map(({ user_id }) => user_id)
}

export async function readManagers(): Promise<Manager[]> {
  const ids = await readManagerIds()
  const names = await readNames(ids)
  return ids.map((id) => ({ id, name: nameOf(names.get(id)) })).sort((first, second) => first.name.localeCompare(second.name, 'he'))
}

type ReportRow = { id: string; owner_id: string; title: string; data: unknown; shared_with_all: boolean; updated_at: string }
type ShareRow = { report_id: string; user_id: string }

/** The manager's own reports and those shared with them, newest first. */
export async function readSavedReports(myId: string): Promise<SavedReport[]> {
  const [reportsAnswer, sharesAnswer, managerIds] = await Promise.all([
    supabase.from('saved_reports').select('id, owner_id, title, data, shared_with_all, updated_at').order('updated_at', { ascending: false }),
    supabase.from('saved_report_shares').select('report_id, user_id'),
    readManagerIds(),
  ])
  const reports = rowsOf(reportsAnswer, NOT_READ) as ReportRow[]
  const shares = rowsOf(sharesAnswer, NOT_READ) as ShareRow[]
  const names = await readNames([...new Set(reports.map(({ owner_id }) => owner_id))])
  return reports.map(({ id, owner_id, title, data, shared_with_all, updated_at }) => {
    const isMine = owner_id === myId
    return {
      id,
      title,
      kind: asFields(data).kind === 'table' ? 'table' : 'flexible',
      ownerId: owner_id,
      ownerName: nameOf(names.get(owner_id)),
      isMine,
      isAbandoned: !managerIds.includes(owner_id),
      sharing: {
        withAll: shared_with_all,
        managerIds: isMine ? shares.filter(({ report_id }) => report_id === id).map(({ user_id }) => user_id) : [],
      },
      updatedAt: updated_at,
    }
  })
}

/** Null when the report was deleted or is not shared any more. */
export async function readSavedReport(id: string): Promise<SavedRow | null> {
  const [row] = rowsOf(await supabase.from('saved_reports').select('title, data, page').eq('id', id), NOT_READ) as SavedRow[]
  return row ?? null
}

/** Without an id this is a new report. Returns the id. */
export async function saveReport(id: string | null, report: Report): Promise<string> {
  const row = savedRow(report)
  const table = supabase.from('saved_reports')
  const [saved] = rowsOf(await (id ? table.update(row).eq('id', id) : table.insert(row)).select('id'), NOT_SAVED) as { id: string }[]
  // No row: it was deleted meanwhile, for example in another window.
  if (!saved) throw new ReportError(GONE, { isGone: true })
  return saved.id
}

/** With whom my report is shared now. */
export async function readSharing(id: string): Promise<Sharing> {
  const [reports, shares] = await Promise.all([
    supabase.from('saved_reports').select('shared_with_all').eq('id', id),
    supabase.from('saved_report_shares').select('user_id').eq('report_id', id),
  ])
  const [report] = rowsOf(reports, NOT_READ) as { shared_with_all: boolean }[]
  const people = rowsOf(shares, NOT_READ) as { user_id: string }[]
  return { withAll: report?.shared_with_all ?? false, managerIds: people.map(({ user_id }) => user_id) }
}

/** People who were removed lose access before anything else, so a failure on the way never leaves them in. */
export async function shareReport(id: string, { withAll, managerIds }: Sharing): Promise<void> {
  const shares = supabase.from('saved_report_shares')
  const current = rowsOf(await shares.select('report_id, user_id').eq('report_id', id), NOT_SHARED) as ShareRow[]
  const before = current.map(({ user_id }) => user_id)
  const wanted = withAll ? [] : [...new Set(managerIds)]
  const removed = before.filter((person) => !wanted.includes(person))
  const added = wanted.filter((person) => !before.includes(person))
  if (removed.length > 0) {
    const { error } = await supabase.from('saved_report_shares').delete().eq('report_id', id).in('user_id', removed)
    if (error) throw new ReportError(NOT_SHARED)
  }
  const updated = rowsOf(await supabase.from('saved_reports').update({ shared_with_all: withAll }).eq('id', id).select('id'), NOT_SHARED)
  if (updated.length === 0) throw new ReportError(NOT_SHARED)
  if (added.length > 0) {
    const { error } = await supabase.from('saved_report_shares').insert(added.map((person) => ({ report_id: id, user_id: person })))
    if (error) throw new ReportError(NOT_SHARED)
  }
}

export async function deleteSavedReport(id: string): Promise<void> {
  const deleted = rowsOf(await supabase.from('saved_reports').delete().eq('id', id).select('id'), NOT_DELETED)
  if (deleted.length === 0) throw new ReportError(NOT_DELETED)
}
