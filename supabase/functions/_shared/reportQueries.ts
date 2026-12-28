/**
 * The data half of a report: which numbers it needs. The model writes it, a saved report keeps it,
 * and both are untrusted, so everything passes validateReportData. What is not on the closed lists
 * is left out and named in `problems`; it is never guessed. The page half of a report is free.
 */
import {
  COLUMNS,
  DIMENSIONS,
  FILTERS,
  MEASURES,
  PERIODS,
  REPORT_DATA_START,
  SOURCE_LABELS,
  isIn,
  measureFits,
} from './reportCatalog.ts'
import type { DimensionId, FilterField, MeasureId, Period, ReportSource } from './reportCatalog.ts'

export type DateRange = { from: string; to: string }
export type ReportFilter = { field: FilterField; op: 'is' | 'is_not'; values: string[] }
export type ReportQuery = {
  id: string
  label: string
  filters: ReportFilter[]
  period?: Period
  from?: string
  to?: string
  measures?: MeasureId[]
  by?: DimensionId
  split?: DimensionId
  limit?: number
  rows?: ReportSource
  columns?: string[]
}
/** A report has a relative `period`, which moves with the day it is opened, or fixed dates. */
export type ReportData = {
  kind: 'table' | 'flexible'
  title: string
  period?: Period
  from?: string
  to?: string
  filters: ReportFilter[]
  queries: ReportQuery[]
}
export type ReportVocab = {
  eventTypes: readonly string[]
  districts: readonly string[]
  vehicleKinds: readonly string[]
}
/** A query with real dates and all of its filters, ready for the database. */
export type ResolvedQuery = Omit<ReportQuery, 'period'> & DateRange & { previous?: DateRange }

const MAX_QUERIES = 24
const MAX_FILTERS = 8
const MAX_MEASURES = 8
const MAX_VALUES = 20
const MAX_NAME_CHARS = 60
const MAX_TITLE_CHARS = 70
export const MAX_REPORT_ROWS = 500
const QUERY_ID = /^[A-Za-z][A-Za-z0-9_]{0,30}$/
const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/

// Dates are plain YYYY-MM-DD texts and the arithmetic runs in UTC, so no time zone can move a day.
const DAY_MS = 24 * 60 * 60 * 1000
const asUtc = (day: string) => new Date(`${day}T00:00:00Z`)
const asDay = (date: Date) => date.toISOString().slice(0, 10)

export function addDays(day: string, count: number): string {
  return asDay(new Date(asUtc(day).getTime() + count * DAY_MS))
}
export function weekStart(day: string): string {
  return addDays(day, -asUtc(day).getUTCDay())
}
export function monthStart(day: string): string {
  return `${day.slice(0, 7)}-01`
}
export function monthEnd(day: string): string {
  return asDay(new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0)))
}
function isDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  return !Number.isNaN(asUtc(value).getTime()) && asDay(asUtc(value)) === value
}

export function resolvePeriod(period: Period, today: string): DateRange {
  const beforeThisMonth = addDays(monthStart(today), -1)
  switch (period) {
    case 'today': return { from: today, to: today }
    case 'yesterday': return { from: addDays(today, -1), to: addDays(today, -1) }
    case 'this_week': return { from: weekStart(today), to: today }
    case 'last_week': return { from: addDays(weekStart(today), -7), to: addDays(weekStart(today), -1) }
    case 'this_month': return { from: monthStart(today), to: today }
    case 'last_month': return { from: monthStart(beforeThisMonth), to: beforeThisMonth }
    case 'last_7_days': return { from: addDays(today, -6), to: today }
    case 'last_30_days': return { from: addDays(today, -29), to: today }
    case 'this_year': return { from: `${today.slice(0, 4)}-01-01`, to: today }
  }
}

/**
 * A month to date is compared with the same days a month earlier; any other range with the days just
 * before it. A day or a week that happens to start on the 1st is not a month.
 */
export function comparisonRange({ from, to }: DateRange, period?: Period): DateRange {
  const isMonthPeriod = !period || period === 'this_month' || period === 'last_month'
  if (!isMonthPeriod || from !== monthStart(from) || to > monthEnd(from)) {
    const days = Math.round((asUtc(to).getTime() - asUtc(from).getTime()) / DAY_MS) + 1
    return { from: addDays(from, -days), to: addDays(from, -1) }
  }
  const lastDayBefore = addDays(from, -1)
  const sameDay = `${lastDayBefore.slice(0, 7)}-${to.slice(8)}`
  const isFullMonth = to === monthEnd(from)
  return { from: monthStart(lastDayBefore), to: isFullMonth || sameDay > lastDayBefore ? lastDayBefore : sameDay }
}

type Fields = Record<string, unknown>
const asFields = (raw: unknown): Fields => (raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Fields) : {})
const asList = (raw: unknown): unknown[] => (Array.isArray(raw) ? raw : [])
const asText = (raw: unknown, max: number) => (typeof raw === 'string' ? raw.trim().slice(0, max) : '')

function allowedValues(field: FilterField, vocab: ReportVocab): readonly string[] | null {
  if (field === 'type') return vocab.eventTypes
  if (field === 'district') return vocab.districts
  if (field === 'vehicle_kind') return vocab.vehicleKinds
  const definition = FILTERS[field]
  return 'values' in definition ? definition.values : null
}

function validateFilter(raw: unknown, vocab: ReportVocab, problems: string[]): ReportFilter[] {
  const { field, op, values } = asFields(raw)
  if (!isIn(FILTERS, field) || (op !== 'is' && op !== 'is_not')) {
    problems.push(`אין סינון כזה: ${JSON.stringify(raw)?.slice(0, 120)}`)
    return []
  }
  const asked = [...new Set(asList(values).map((value) => asText(String(value), MAX_NAME_CHARS)).filter(Boolean))]
  if (asked.length > MAX_VALUES) {
    problems.push(`לסינון ${field} יש יותר מ-${MAX_VALUES} ערכים`)
    return []
  }
  const allowed = allowedValues(field, vocab)
  const isRange = asked.length === 2 && asked.every((value) => CLOCK_TIME.test(value))
  const kept = field === 'hours' ? (isRange ? asked : []) : asked.filter((value) => !allowed || allowed.includes(value))
  const refused = asked.filter((value) => !kept.includes(value))
  if (refused.length > 0) problems.push(`הסינון ${field} לא מכיר את הערכים: ${refused.join(', ')}`)
  else if (kept.length === 0) problems.push(`לסינון ${field} אין ערכים`)
  return refused.length === 0 && kept.length > 0 ? [{ field, op, values: kept }] : []
}

/** The filters, or null when one of them can't be kept: without it the numbers would be wider than asked. */
function validateFilters(raw: unknown, vocab: ReportVocab, problems: string[]): ReportFilter[] | null {
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw) || raw.length > MAX_FILTERS) {
    problems.push(`הסינונים צריכים להיות רשימה של עד ${MAX_FILTERS}`)
    return null
  }
  const filters = raw.flatMap((filter) => validateFilter(filter, vocab, problems))
  return filters.length === raw.length ? filters : null
}

type Dates = Pick<ReportData, 'period' | 'from' | 'to'>

/** The dates a report or a query asks for, empty when it does not ask, or null when they don't exist. */
function validateDates(raw: Fields, problems: string[]): Dates | null {
  if (isIn(PERIODS, raw.period)) return { period: raw.period }
  if (raw.period) {
    problems.push(`אין תקופה בשם ${String(raw.period).slice(0, MAX_NAME_CHARS)}`)
    return null
  }
  if (raw.from === undefined && raw.to === undefined) return {}
  if (!isDay(raw.from) || !isDay(raw.to)) {
    problems.push(`תאריכים לא תקינים: ${String(raw.from)} עד ${String(raw.to)}`)
    return null
  }
  return raw.from <= raw.to ? { from: raw.from, to: raw.to } : { from: raw.to, to: raw.from }
}

function validateLimit(raw: Fields): Pick<ReportQuery, 'limit'> {
  const limit = Math.round(Number(raw.limit))
  return limit > 0 ? { limit: Math.min(MAX_REPORT_ROWS, limit) } : {}
}

function validateList(raw: Fields, base: ReportQuery, problems: string[]): ReportQuery[] {
  if (!isIn(SOURCE_LABELS, raw.rows)) {
    problems.push(`${base.id}: אין רשימה בשם ${String(raw.rows)}`)
    return []
  }
  const known = COLUMNS[raw.rows]
  const asked = [...new Set(asList(raw.columns))]
  const columns = asked.filter((column): column is string => isIn(known, column))
  asked.filter((column) => !isIn(known, column)).forEach((column) => problems.push(`${base.id}: אין עמודה בשם ${String(column)}`))
  return [{ ...base, rows: raw.rows, columns: columns.length > 0 ? columns : Object.keys(known), ...validateLimit(raw) }]
}

function validateMeasures(raw: Fields, by: DimensionId | undefined, id: string, problems: string[]): MeasureId[] {
  const kept = [...new Set(asList(raw.measures))].filter((measure): measure is MeasureId => {
    if (!isIn(MEASURES, measure)) {
      problems.push(`${id}: אין מדד בשם ${String(measure)}`)
      return false
    }
    if (by && !measureFits(measure, by)) {
      problems.push(`${id}: אי אפשר לחלק את ${measure} לפי ${by}`)
      return false
    }
    return true
  })
  if (kept.length === 0) problems.push(`${id}: אין מדדים`)
  return kept.slice(0, MAX_MEASURES)
}

const isAboutPeople = (dimension: DimensionId) => 'people' in DIMENSIONS[dimension]

function splitProblem(split: unknown, by: DimensionId, measure: MeasureId): boolean {
  if (!isIn(DIMENSIONS, split) || split === by || !measureFits(measure, split)) return true
  // A row of one person and a column of another person's role would mix the two.
  return isAboutPeople(split) && isAboutPeople(by)
}

function validateGroups(raw: Fields, base: ReportQuery, problems: string[]): ReportQuery[] {
  if (raw.by && !isIn(DIMENSIONS, raw.by)) {
    problems.push(`${base.id}: אין חלוקה בשם ${String(raw.by)}`)
    return []
  }
  const by = isIn(DIMENSIONS, raw.by) ? raw.by : undefined
  const measures = validateMeasures(raw, by, base.id, problems)
  if (measures.length === 0) return []
  if (!by) return [{ ...base, measures }]

  const query: ReportQuery = { ...base, measures, by }
  if (raw.split && splitProblem(raw.split, by, measures[0])) problems.push(`${base.id}: אי אפשר לפצל לפי ${String(raw.split)}`)
  else if (raw.split) Object.assign(query, { split: raw.split, measures: measures.slice(0, 1) })
  return [{ ...query, ...validateLimit(raw) }]
}

function validateQuery(rawQuery: unknown, vocab: ReportVocab, problems: string[]): ReportQuery[] {
  const raw = asFields(rawQuery)
  if (typeof raw.id !== 'string' || !QUERY_ID.test(raw.id)) {
    problems.push(`שם שאילתה לא תקין: ${String(raw.id).slice(0, MAX_NAME_CHARS)}`)
    return []
  }
  const filters = validateFilters(raw.filters, vocab, problems)
  const dates = validateDates(raw, problems)
  if (!filters || !dates) return []
  const base: ReportQuery = {
    id: raw.id,
    label: asText(raw.label, MAX_NAME_CHARS) || raw.id,
    ...dates,
    filters,
  }
  return raw.rows ? validateList(raw, base, problems) : validateGroups(raw, base, problems)
}

function withoutRepeatedIds(queries: ReportQuery[], problems: string[]): ReportQuery[] {
  const seen = new Set<string>()
  return queries.filter(({ id }) => {
    if (seen.has(id)) problems.push(`השם ${id} מופיע בשתי שאילתות`)
    const isNew = !seen.has(id)
    seen.add(id)
    return isNew
  })
}

export function validateReportData(rawData: unknown, vocab: ReportVocab): { data: ReportData; problems: string[] } {
  const raw = asFields(rawData)
  const problems: string[] = []
  const dates = validateDates(raw, problems)
  const filters = validateFilters(raw.filters, vocab, problems)
  const rawQueries = asList(raw.queries)
  if (rawQueries.length > MAX_QUERIES) problems.push(`יותר מ-${MAX_QUERIES} שאילתות בדוח אחד`)
  const queries = rawQueries.slice(0, MAX_QUERIES).flatMap((query) => validateQuery(query, vocab, problems))
  const data: ReportData = {
    kind: raw.kind === 'table' ? 'table' : 'flexible',
    title: asText(raw.title, MAX_TITLE_CHARS) || 'דוח',
    ...(dates?.period || dates?.from ? dates : { period: 'this_month' as const }),
    filters: filters ?? [],
    queries: filters && dates ? withoutRepeatedIds(queries, problems) : [],
  }
  return { data, problems }
}

/** Real dates for a period or fixed dates. A range that has started ends today at the latest. */
export function resolveDates(dates: Dates, today: string): DateRange {
  if (dates.period) return resolvePeriod(dates.period, today)
  if (!dates.from || !dates.to) return resolvePeriod('this_month', today)
  return { from: dates.from, to: dates.from <= today && dates.to > today ? today : dates.to }
}

function resolveQuery(report: ReportData, query: ReportQuery, today: string): ResolvedQuery {
  const { period, from, to, ...rest } = query
  const range = resolveDates(period || from ? { period, from, to } : report, today)
  const resolved: ResolvedQuery = { ...rest, ...range, filters: [...report.filters, ...query.filters] }
  const previous = comparisonRange(range, period ?? (from ? undefined : report.period))
  const isTotal = Boolean(query.measures) && !query.by
  return isTotal && previous.from >= REPORT_DATA_START ? { ...resolved, previous } : resolved
}

/** The queries of a report as of today, each with its own dates and with the filters of the report. */
export function resolveQueries(report: ReportData, today: string): ResolvedQuery[] {
  return report.queries.map((query) => resolveQuery(report, query, today))
}
