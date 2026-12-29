/**
 * The numbers as a report's page reads them (R.data in the page). The database returns cells by
 * key; here they get names, order and the periods in which nothing happened.
 */
import { COLUMNS, DIMENSIONS, FILTERS, MEASURES, REPORT_DATA_START, SOURCE_LABELS } from '../../../supabase/functions/_shared/reportCatalog'
import type { DimensionDefinition, DimensionId, MeasureId, ReportSource } from '../../../supabase/functions/_shared/reportCatalog'
import { MAX_REPORT_ROWS, addDays, monthEnd, monthStart, weekStart } from '../../../supabase/functions/_shared/reportQueries'
import type { DateRange, ReportFilter, ResolvedQuery } from '../../../supabase/functions/_shared/reportQueries'
import type { MissingQuery } from './report'

/** [row key, column key, measure, value], as report_compute returns them. */
export type ReportCell = [string, string, string, number]
/** `rowTotals`: the cells of a split query without its split. `whole`: one number for each measure, without any division.
 * Parts may not add up to either, because one event can belong to several people. */
export type QueryAnswer = { cells: ReportCell[]; previous: ReportCell[] | null; rowTotals?: ReportCell[]; whole?: ReportCell[] }
/** Full name and call sign by person id. */
export type PeopleNames = Record<string, [string | null, string | null]>
export type ReportRecord = Record<string, unknown> & { id: string }

export type TotalData = {
  kind: 'total'
  label: string
  names: Record<string, string>
  values: Record<string, number>
  previous: Record<string, number | null>
  previousText: string
}
export type GroupRow = { key: string; label: string; date?: string; partial?: true; values: number[]; parts?: number[] }
export type GroupData = {
  kind: 'group'
  label: string
  by: string
  names: string[]
  measures: MeasureId[]
  /** Names of the columns of a split, and their keys in the same order. */
  series: string[]
  seriesKeys: string[]
  /** How many rows there are, also those a limit left out. */
  total: number
  /** Every measure without the division into rows, and which of the measures are averages. */
  whole: number[]
  averages: number[]
  /** The sum of all the rows for every measure, and the measures whose rows overlap: an event with three volunteers is in three rows. */
  rowsSum: number[]
  overlapping: number[]
  rows: GroupRow[]
}
export type ListData = { kind: 'list'; source: ReportSource; label: string; names: string[]; total: number; rows: { values: (string | number)[] }[] }
export type QueryData = TotalData | GroupData | ListData
export type PageData = Record<string, QueryData>
/** Stands for a query of a saved report that the system no longer knows. */
export type MissingData = { kind: 'missing'; label: string }
/** What the page itself gets. */
export type FrameData = Record<string, QueryData | MissingData>

export function withMissing(data: PageData, missing: MissingQuery[] = []): FrameData {
  return { ...Object.fromEntries(missing.map(({ id, label }) => [id, { kind: 'missing' as const, label }])), ...data }
}

const UNKNOWN = 'לא ידוע'
const NOT_IN_A_SHIFT = 'לא במשמרת'
const AVERAGES: MeasureId[] = ['avg_minutes', 'events_per_shift']
const definitionOf = (dimension: DimensionId): DimensionDefinition => DIMENSIONS[dimension]

export const showDay = (day: string) => day.split('-').reverse().join('.')
export const showDayAndMonth = (day: string) => showDay(day).slice(0, 5)
export const showRange = ({ from, to }: DateRange) => (from === to ? showDay(from) : `${showDay(from)} עד ${showDay(to)}`)

const PERIOD_START: Record<string, (day: string) => string> = { day: (day) => day, week: weekStart, month: monthStart }

function periodEnd(dimension: DimensionId, start: string): string {
  if (dimension === 'week') return addDays(start, 6)
  return dimension === 'month' ? monthEnd(start) : start
}

/** Before the system had data there is nothing to count, and a zero would say that nothing happened. */
const firstDayWithData = (from: string) => (from < REPORT_DATA_START ? REPORT_DATA_START : from)

function periodsIn(dimension: DimensionId, { from, to }: DateRange): string[] {
  const starts: string[] = []
  for (let start = PERIOD_START[dimension](firstDayWithData(from)); start <= to; start = addDays(periodEnd(dimension, start), 1)) starts.push(start)
  return starts
}

function personName(id: string, names: PeopleNames): string {
  const [fullName, callsign] = names[id] ?? []
  return fullName || callsign || UNKNOWN
}

function keyLabel(dimension: DimensionId, key: string, names: PeopleNames): string {
  const { time, labels } = definitionOf(dimension)
  if (key === '') return dimension === 'shift_kind' || dimension === 'shift_vehicle' ? NOT_IN_A_SHIFT : UNKNOWN
  if (time) return dimension === 'month' ? showDay(key).slice(3) : showDayAndMonth(key)
  if (dimension === 'responder' || dimension === 'lead') return personName(key, names)
  return labels?.[key] ?? key
}

const HOURS_IN_A_DAY = 24

/** The hours from the first time to the last, over midnight too: 22:00 to 06:00 is 22, 23, 0 ... 5. */
function hoursBetween([from, to]: string[]): string[] {
  const first = Number(from.slice(0, 2))
  // An end of 06:00 does not include the hour of six, and 06:30 does.
  const last = Number(to.slice(0, 2)) - (to.endsWith(':00') ? 1 : 0)
  const count = ((last - first + HOURS_IN_A_DAY) % HOURS_IN_A_DAY) + 1
  return Array.from({ length: count }, (_, place) => String((first + place) % HOURS_IN_A_DAY).padStart(2, '0'))
}

const isKept = ({ op, values }: ReportFilter, key: string) => values.includes(key) === (op === 'is')

/** The parts of a clock or a week that a chart shows even when nothing happened in them. Those a filter took out are left out. */
function fixedKeys(dimension: DimensionId, filters: ReportFilter[]): string[] {
  const whole = [...(definitionOf(dimension).order ?? [])]
  if (dimension === 'weekday') {
    const weekdayFilters = filters.filter(({ field }) => field === 'weekday')
    return whole.filter((key) => weekdayFilters.every((filter) => isKept(filter, key)))
  }
  if (dimension !== 'hour' && dimension !== 'part_of_day') return []
  const hourFilters = filters.filter(({ field }) => field === 'hours')
  if (hourFilters.length === 0) return whole
  const [onlyFilter] = hourFilters
  return dimension === 'hour' && hourFilters.length === 1 && onlyFilter.op === 'is' ? hoursBetween(onlyFilter.values) : []
}

/** Every key in the order it is shown: periods and fixed orders as they are, the rest from high to low. */
function orderedKeys(dimension: DimensionId, query: ResolvedQuery, sizes: Map<string, number>, labelOf: (key: string) => string): string[] {
  const { time, order } = definitionOf(dimension)
  if (time) return periodsIn(dimension, query)
  const keys = [...sizes.keys()]
  if (order) {
    const fixed = fixedKeys(dimension, query.filters)
    const others = keys.filter((key) => !fixed.includes(key))
    const place = (key: string) => (key === '' ? order.length : order.indexOf(key))
    const inOrder = (some: string[]) => some.sort((a, b) => place(a) - place(b))
    // The hours of a night go over midnight, so they keep the order in which they pass.
    return dimension === 'hour' ? [...fixed, ...inOrder(others)] : inOrder([...fixed, ...others])
  }
  return keys.sort((a, b) => sizes.get(b)! - sizes.get(a)! || labelOf(a).localeCompare(labelOf(b), 'he'))
}

function sizesOf(cells: ReportCell[], measure: MeasureId, keyAt: 0 | 1): Map<string, number> {
  const sizes = new Map<string, number>()
  for (const cell of cells) sizes.set(cell[keyAt], (sizes.get(cell[keyAt]) ?? 0) + (cell[2] === measure ? cell[3] : 0))
  return sizes
}

function totalData(query: ResolvedQuery, answer: QueryAnswer): TotalData {
  const measures = query.measures ?? []
  const valueIn = (cells: ReportCell[], measure: MeasureId) => cells.find((cell) => cell[2] === measure)?.[3] ?? 0
  const byMeasure = <T>(read: (measure: MeasureId) => T) => Object.fromEntries(measures.map((measure) => [measure, read(measure)]))
  return {
    kind: 'total',
    label: query.label,
    names: byMeasure((measure) => MEASURES[measure].label),
    values: byMeasure((measure) => valueIn(answer.cells, measure)),
    previous: byMeasure((measure) => (query.previous && answer.previous ? valueIn(answer.previous, measure) : null)),
    previousText: query.previous ? `${showDayAndMonth(query.previous.from)} עד ${showDayAndMonth(query.previous.to)}` : '',
  }
}

const sumOf = (values: number[]) => values.reduce((sum, value) => sum + value, 0)

function valueFinder(cells: ReportCell[]) {
  const values = new Map(cells.map(([key, part, measure, value]) => [JSON.stringify([key, part, measure]), value]))
  return (key: string, part: string, measure: MeasureId) => values.get(JSON.stringify([key, part, measure])) ?? 0
}

/** Whether rows add up to more than the whole. Hours and km are rounded to 0.1 in every row, so they may pass it by that. */
function isOverlapping(values: number[], whole: number): boolean {
  const isRounded = [...values, whole].some((value) => !Number.isInteger(value))
  return sumOf(values) - whole > (isRounded ? 0.05 * (values.length + 1) : 0) + 1e-6
}

function groupData(query: ResolvedQuery, by: DimensionId, { cells, rowTotals = [], whole = [] }: QueryAnswer, names: PeopleNames): GroupData {
  const measures = query.measures ?? []
  const { split } = query
  const partAt = valueFinder(cells)
  const totalAt = split ? valueFinder(rowTotals) : partAt
  const keysOf = (dimension: DimensionId, sizes: Map<string, number>) =>
    orderedKeys(dimension, query, sizes, (key) => keyLabel(dimension, key, names))
  const seriesKeys = split ? keysOf(split, sizesOf(cells, measures[0], 1)) : []
  const keys = keysOf(by, sizesOf(split ? rowTotals : cells, measures[0], 0))

  const limit = query.limit ?? MAX_REPORT_ROWS
  // The last eight weeks, and not the first eight.
  const shownKeys = definitionOf(by).time ? keys.slice(-limit) : keys.slice(0, limit)
  const rows = shownKeys.map((key): GroupRow => {
    const row: GroupRow = { key, label: keyLabel(by, key, names), values: measures.map((measure) => totalAt(key, '', measure)) }
    if (definitionOf(by).time) {
      row.date = key
      if (key < firstDayWithData(query.from) || periodEnd(by, key) > query.to) row.partial = true
    }
    if (split) row.parts = seriesKeys.map((part) => partAt(key, part, measures[0]))
    return row
  })
  const wholes = measures.map((measure) => valueFinder(whole)('', '', measure))
  const allValues = measures.map((measure) => keys.map((key) => totalAt(key, '', measure)))
  return {
    kind: 'group',
    label: query.label,
    by: definitionOf(by).label,
    names: measures.map((measure) => MEASURES[measure].label),
    measures,
    series: split ? seriesKeys.map((key) => keyLabel(split, key, names)) : [],
    seriesKeys,
    total: keys.length,
    whole: wholes,
    rowsSum: allValues.map(sumOf),
    overlapping: allValues.flatMap((values, place) => (isOverlapping(values, wholes[place]) ? [place] : [])),
    averages: measures.flatMap((measure, place) => (AVERAGES.includes(measure) ? [place] : [])),
    rows,
  }
}

const RECORD_VALUE_LABELS: Record<string, Readonly<Record<string, string>>> = {
  role: DIMENSIONS.role.labels,
  origin: { regular: 'רגיל', shift: 'משמרת' },
  status: DIMENSIONS.status.labels,
  vehicle: DIMENSIONS.shift_vehicle.labels,
  taken_when: DIMENSIONS.taken_when.labels,
  kind: { ...DIMENSIONS.shift_kind.labels, photo: 'תמונה', video: 'סרטון' },
}

/** One value of a record as a person reads it. */
export function recordValue(record: ReportRecord, column: string): string | number {
  const value = record[column]
  if (value === null || value === undefined) return ''
  if (column === 'date') return showDay(String(value))
  return typeof value === 'number' ? value : (RECORD_VALUE_LABELS[column]?.[String(value)] ?? String(value))
}

export function columnLabel(source: ReportSource, column: string): string {
  return (COLUMNS[source] as Record<string, string>)[column] ?? column
}

export function listData(query: ResolvedQuery, source: ReportSource, records: ReportRecord[], total: number): ListData {
  const columns = query.columns ?? []
  return {
    kind: 'list',
    source,
    label: query.label,
    names: columns.map((column) => columnLabel(source, column)),
    total: Math.min(total, query.limit ?? total),
    rows: records.map((record) => ({ values: columns.map((column) => recordValue(record, column)) })),
  }
}

/** The data of a query of numbers. Lists of records are read on their own and built by listData. */
export function computedData(query: ResolvedQuery, answer: QueryAnswer, names: PeopleNames): TotalData | GroupData {
  return query.by ? groupData(query, query.by, answer, names) : totalData(query, answer)
}

export function sourcesOf(query: Pick<ResolvedQuery, 'rows' | 'measures'>): ReportSource[] {
  if (query.rows) return [query.rows]
  return [...new Set((query.measures ?? []).map((measure) => MEASURES[measure].source))]
}

/** Which filters did not apply to a kind of record, such as a district for shifts. */
export function skippedFilters(queries: ResolvedQuery[]): string[] {
  const notes = queries.flatMap((query) =>
    sourcesOf(query).flatMap((source) => {
      const skipped = query.filters.filter(({ field }) => !(FILTERS[field].sources as readonly ReportSource[]).includes(source))
      if (skipped.length === 0) return []
      return [`${SOURCE_LABELS[source]}: בלי הסינון לפי ${[...new Set(skipped.map(({ field }) => FILTERS[field].label))].join(', ')}`]
    }),
  )
  return [...new Set(notes)]
}

const FILTER_VALUE_LABELS: Partial<Record<ReportFilter['field'], Readonly<Record<string, string>>>> = {
  origin: DIMENSIONS.origin.labels,
  missing: { documentation: 'תיעוד', media: 'תמונות' },
  cancelled: { yes: 'כן' },
  shift_kind: DIMENSIONS.shift_kind.labels,
  shift_vehicle: DIMENSIONS.shift_vehicle.labels,
  role: DIMENSIONS.role.labels,
  weekday: DIMENSIONS.weekday.labels,
}

export function filterText({ field, op, values }: ReportFilter): string {
  const labels = FILTER_VALUE_LABELS[field]
  const isNot = op === 'is_not'
  const between = field === 'hours' ? ' עד ' : isNot ? ' ולא ' : ' או '
  return `${FILTERS[field].label}: ${isNot ? 'לא ' : ''}${values.map((value) => labels?.[value] ?? value).join(between)}`
}

/** The records a clicked number stands for. */
export type RecordsRequest = { query: ResolvedQuery; source: ReportSource; measure: MeasureId; key: string | null; part: string | null; title: string }

/** `path` comes from inside the page: "sum.events" or "byLead.0.1". Anything it cannot name is ignored. */
export function recordsBehind(path: string, queries: ResolvedQuery[], data: PageData): RecordsRequest | null {
  const [id, first, second] = path.split('.')
  const query = queries.find((candidate) => candidate.id === id)
  const shown = Object.hasOwn(data, id) ? data[id] : undefined
  if (!query || !shown || shown.kind === 'list') return null
  if (shown.kind === 'total') {
    if (!Object.hasOwn(shown.values, first ?? '')) return null
    const measure = first as MeasureId
    return { query, source: MEASURES[measure].source, measure, key: null, part: null, title: MEASURES[measure].label }
  }
  const row = shown.rows[Number(first)]
  if (!row) return null
  const place = second === undefined ? null : Number(second)
  const hasPart = Boolean(row.parts) && place !== null
  const measure = shown.measures[row.parts ? 0 : (place ?? 0)]
  if (!measure || (hasPart && shown.seriesKeys[place!] === undefined)) return null
  const title = [row.label, hasPart ? shown.series[place!] : '', MEASURES[measure].label].filter(Boolean).join(', ')
  return { query, source: MEASURES[measure].source, measure, key: row.key, part: hasPart ? shown.seriesKeys[place!] : null, title }
}
