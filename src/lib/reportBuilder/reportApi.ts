import type { ComposeLine, ComposeRequest } from '../../../supabase/functions/_shared/reportCompose'
import type { ReportSource } from '../../../supabase/functions/_shared/reportCatalog'
import { MAX_REPORT_ROWS, resolveDates, resolveQueries } from '../../../supabase/functions/_shared/reportQueries'
import type { DateRange, ReportData, ReportVocab, ResolvedQuery } from '../../../supabase/functions/_shared/reportQueries'
import { supabase } from '../supabase'
import { computedData, listData, sourcesOf } from './pageData'
import type { ListData, PageData, PeopleNames, QueryAnswer, RecordsRequest, ReportRecord } from './pageData'
import { ReportError } from './reportError'

let vocabPromise: Promise<ReportVocab> | null = null
/** The closed lists of the system, read once. Claude is told the same lists. */
export function readReportVocab(): Promise<ReportVocab> {
  vocabPromise ??= Promise.all(['event_types', 'districts', 'vehicle_kinds'].map(async (table) => {
    const { data, error } = await supabase.from(table).select('name').eq('active', true)
    if (error) throw error
    return (data as { name: string }[]).map((row) => row.name)
  })).then(([eventTypes, districts, vehicleKinds]) => ({ eventTypes, districts, vehicleKinds }))
  vocabPromise.catch(() => {
    vocabPromise = null
  })
  return vocabPromise
}

// ---- Numbers ----

type DatabaseError = { code?: string; message: string }
function asReportError({ code, message }: DatabaseError): ReportError {
  if (code === 'P0002') {
    const unknownName = message.split(': ').slice(1).join(': ')
    return new ReportError(`לא מצאתי במערכת מישהו בשם ${unknownName}.`, { unknownName })
  }
  if (code === '22023') return new ReportError('המערכת לא הכירה את אחת השאילתות.', { repairHint: `המערכת לא קיבלה שאילתה: ${message}` })
  if (code === '57014') return new ReportError('החישוב ארך יותר מדי זמן. נסו תקופה קצרה יותר.')
  if (code === '42501') return new ReportError('רק מנהלים יכולים לראות את הדוחות האלה.')
  return new ReportError('לא הצלחתי לחשב את המספרים. נסו שוב בעוד רגע.')
}

type ComputeQuery = Pick<ResolvedQuery, 'id' | 'from' | 'to' | 'filters' | 'measures' | 'by' | 'split' | 'previous'>
type ComputeAnswer = { answers: Record<string, QueryAnswer>; names: PeopleNames }

const MAX_QUERIES_IN_A_CALL = 24
async function compute(queries: ComputeQuery[]): Promise<ComputeAnswer> {
  const calls: ComputeQuery[][] = []
  for (let first = 0; first < queries.length; first += MAX_QUERIES_IN_A_CALL) calls.push(queries.slice(first, first + MAX_QUERIES_IN_A_CALL))
  const parts = await Promise.all(calls.map(async (part) => {
    const { data, error } = await supabase.rpc('report_compute', { p_queries: part })
    if (error) throw asReportError(error)
    return data as ComputeAnswer
  }))
  return {
    answers: Object.assign({}, ...parts.map((part) => part.answers)) as ComputeAnswer['answers'],
    names: Object.assign({}, ...parts.map((part) => part.names)) as PeopleNames,
  }
}

const rowTotalsId = (id: string) => `${id}.rows`
const wholeId = (id: string) => `${id}.whole`
/** What the database is asked for one query. A divided query also asks for its numbers without the split and without any division. */
function computeQueries({ id, from, to, filters, measures, by, split, previous }: ResolvedQuery): ComputeQuery[] {
  const query: ComputeQuery = { id, from, to, filters, measures, ...(by && { by }), ...(split && { split }), ...(previous && { previous }) }
  const undivided = { from, to, filters, measures }
  return [
    query,
    ...(split ? [{ id: rowTotalsId(id), ...undivided, by }] : []),
    ...(by ? [{ id: wholeId(id), ...undivided }] : []),
  ]
}

export type RecordsPage = { total: number; records: ReportRecord[] }
/** One page of the records behind a number, or of a whole query when no number is named. */
export async function readRecords(
  { query, source, measure, key, part }: Pick<RecordsRequest, 'query' | 'source'> & Partial<RecordsRequest>,
  offset = 0,
  limit = 50,
): Promise<RecordsPage> {
  const { from, to, filters, by, split } = query
  const { data, error } = await supabase.rpc('report_records', {
    p_query: { id: query.id, from, to, filters, ...(by && { by }), ...(split && { split }) },
    p_source: source,
    p_measure: measure ?? null,
    p_key: key ?? null,
    p_part: part ?? null,
    p_limit: limit,
    p_offset: offset,
  })
  if (error) throw asReportError(error)
  return data as RecordsPage
}

export type ReportNumbers = {
  /** The dates of the report itself. A query may have its own. */
  range: DateRange
  queries: ResolvedQuery[]
  data: PageData
  /** How many records of each kind the report stands on. A kind is left out when its queries count different records. */
  basis: { source: ReportSource; count: number }[]
}

const RECORDS_IN_A_CALL = 1000
/** The first `count` records of a query, or every one of them. */
export async function readAllRecords(query: ResolvedQuery, source: ReportSource, count = Infinity): Promise<RecordsPage> {
  const records: ReportRecord[] = []
  let wanted = Math.min(query.limit ?? Infinity, count)
  let total = 0
  while (records.length < wanted) {
    const page = await readRecords({ query, source }, records.length, Math.min(RECORDS_IN_A_CALL, wanted - records.length))
    records.push(...page.records)
    total = Math.min(page.total, query.limit ?? page.total)
    wanted = page.records.length === 0 ? records.length : Math.min(wanted, page.total)
  }
  return { total, records }
}

/** A list with every one of its rows. The page shows the first MAX_REPORT_ROWS only. */
export async function readWholeList(query: ResolvedQuery, source: ReportSource): Promise<ListData> {
  const { records } = await readAllRecords(query, source)
  return listData(query, source, records, records.length)
}

const basisId = (source: ReportSource) => `basis.${source}`
/** One count for each kind of record, when all the queries about it have the same dates and filters. */
export function basisQueries(queries: ResolvedQuery[]): { source: ReportSource; query: ComputeQuery }[] {
  const sources = [...new Set(queries.flatMap(sourcesOf))]
  return sources.flatMap((source) => {
    const scopes = queries.filter((query) => sourcesOf(query).includes(source)).map(({ from, to, filters }) => ({ from, to, filters }))
    const isOneScope = new Set(scopes.map((scope) => JSON.stringify(scope))).size === 1
    // The three kinds of records are also the names of the measures that count them.
    return isOneScope ? [{ source, query: { id: basisId(source), ...scopes[0], measures: [source] } }] : []
  })
}

/** Computes every query of a report as of `today`, with the permissions of whoever is signed in. */
export async function readReportNumbers(report: ReportData, today: string): Promise<ReportNumbers> {
  const queries = resolveQueries(report, today)
  const lists = queries.filter((query) => query.rows)
  const numbers = queries.filter((query) => !query.rows)
  const counted = basisQueries(queries)

  const [{ answers, names }, basisAnswer, ...listPages] = await Promise.all([
    compute(numbers.flatMap(computeQueries)),
    compute(counted.map(({ query }) => query)),
    ...lists.map((query) => readRecords({ query, source: query.rows! }, 0, query.limit ?? MAX_REPORT_ROWS)),
  ])
  const data: PageData = {}
  for (const query of queries) {
    const place = lists.indexOf(query)
    data[query.id] =
      place >= 0
        ? listData(query, query.rows!, listPages[place].records, listPages[place].total)
        : computedData(query, { ...answers[query.id], rowTotals: answers[rowTotalsId(query.id)]?.cells, whole: answers[wholeId(query.id)]?.cells }, names)
  }
  const basis = counted.map(({ source }) => ({ source, count: basisAnswer.answers[basisId(source)]?.cells[0]?.[3] ?? 0 }))
  return { range: resolveDates(report, today), queries, data, basis }
}

// ---- Claude ----

const COMPOSE_MESSAGES: Record<string, string> = {
  rate_limited: 'יותר מדי בקשות ברצף. נסו שוב בעוד דקה.',
  month_limit: 'הגענו לתקרת הבקשות החודשית של הדוחות. הדוחות הקיימים ממשיכים לעבוד.',
  too_long: 'הבקשה או הדוח ארוכים מדי.',
  forbidden: 'רק מנהלים יכולים לבנות דוחות.',
  unauthorized: 'ההתחברות פגה. צריך להתחבר שוב.',
  timeout: 'Claude לא ענה בזמן. הדוח לא השתנה, ואפשר לנסות שוב.',
  refused: 'Claude לא יכול לעזור בבקשה הזאת. אפשר לנסח אותה אחרת.',
}
const COMPOSE_FAILED = 'הבקשה לא הצליחה. הדוח לא השתנה, ואפשר לנסות שוב.'
const composeError = (code: string) => new ReportError(COMPOSE_MESSAGES[code] ?? COMPOSE_FAILED)

/** Reads the streamed lines and returns the whole answer. `onText` hears it grow. */
export async function readComposeStream(body: ReadableStream<Uint8Array>, onText: (answer: string) => void): Promise<string> {
  const reader = body.pipeThrough(new TextDecoderStream() as ReadableWritablePair<string, Uint8Array>).getReader()
  let answer = ''
  let unread = ''
  let isEnded = false
  const readLine = (written: string) => {
    if (!written.trim()) return
    const line = JSON.parse(written) as ComposeLine
    if ('error' in line) throw composeError(line.error)
    if ('stop' in line) {
      if (line.stop === 'refused') throw composeError('refused')
      isEnded = true
    } else {
      answer += line.text
      onText(answer)
    }
  }
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    const lines = (unread + value).split('\n')
    unread = lines.pop() ?? ''
    lines.forEach(readLine)
  }
  readLine(unread)
  // The connection closed in the middle: half an answer is not an answer.
  if (!isEnded) throw new ReportError(COMPOSE_FAILED)
  return answer
}

/** Asks Claude for a report or a change. The answer is raw text; readReportAnswer reads it. */
export async function askForReport(request: ComposeRequest, signal: AbortSignal, onText: (answer: string) => void): Promise<string> {
  const { data: { session } } = await supabase.auth.getSession()
  const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/report-compose`, {
    method: 'POST',
    signal,
    headers: {
      Authorization: `Bearer ${session?.access_token ?? ''}`,
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(request),
  })
  if (!response.ok || !response.body) {
    const failure = (await response.json().catch(() => null)) as { error?: string } | null
    throw composeError(failure?.error ?? '')
  }
  return readComposeStream(response.body, onText)
}
