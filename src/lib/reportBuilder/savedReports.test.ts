import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resolveQueries } from '../../../supabase/functions/_shared/reportQueries'
import type { ReportVocab } from '../../../supabase/functions/_shared/reportQueries'
import type { Report } from './report'
import { ReportError } from './reportError'
import { deleteSavedReport, readManagers, readSavedReport, readSavedReports, readSharing, reportFromSaved, savedRow, saveReport, shareReport, withoutName } from './savedReports'
import type { Sharing } from './savedReports'
import { savedAfterChange } from './savedState'
import { knownNumbers } from './strangeNumbers'

// ---- A small database with the rules of the real one, as seen by ME ----

type Row = Record<string, unknown>
type Action = 'select' | 'insert' | 'update' | 'delete'
type Answer = { data: unknown; error: { code: string; message: string } | null; count: number | null }
const ME = 'me'

let tables: Record<string, Row[]>
/** What changed about who can see a report, in order. */
let effects: string[]
/** An action that fails, such as "saved_reports.update". */
let failing: string
let columnsSent: Set<string>

const refused = (code: string): Answer => ({ data: null, error: { code, message: 'refused' }, count: null })
const report = (id: unknown) => tables.saved_reports.find((row) => row.id === id)
const sharesOf = (id: unknown) => tables.saved_report_shares.filter((row) => row.report_id === id)
const peopleOf = (id: unknown) => sharesOf(id).map((row) => row.user_id).sort()
const owns = (id: unknown) => report(id)?.owner_id === ME
const isManager = (id: unknown) => tables.report_people_roles.some((row) => row.user_id === id && row.role === 'admin')

/** The rows each action may reach. Like RLS, the others are left out without an error. */
function isReachable(table: string, action: Action, row: Row): boolean {
  if (table === 'saved_report_shares') return owns(row.report_id) || (action === 'select' && row.user_id === ME)
  if (table !== 'saved_reports' || row.owner_id === ME) return true
  const isSeen = row.shared_with_all === true || peopleOf(row.id).includes(ME)
  return isSeen && (action === 'select' || (action === 'delete' && !isManager(row.owner_id)))
}

const WRITABLE: Record<string, string[]> = { saved_reports: ['title', 'data', 'page', 'shared_with_all'], saved_report_shares: ['report_id', 'user_id'] }

/** One selected column: "title", "kind:data->>kind" or "owner:profiles(full_name)". */
function selected(row: Row, item: string): [string, unknown] {
  const [, alias, name, key, embedded] = item.match(/^(?:(\w+):)?(\w+)(?:->>?(\w+))?(?:!\w+)*(\(.*\))?$/)!
  if (embedded) {
    const inside = embedded.slice(1, -1)
    const owner = tables.profiles.find(({ id }) => id === row.owner_id)
    if (name === 'profiles') return [alias ?? name, owner ? project(owner, inside) : null]
    const shares = sharesOf(row.id).filter((share) => isReachable(name, 'select', share))
    return [alias ?? name, shares.map((share) => project(share, inside))]
  }
  columnsSent.add(name)
  return [alias ?? key ?? name, key ? (row[name] as Row)[key] : row[name]]
}
function project(row: Row, columns: string): Row {
  const wanted = columns === '*' ? Object.keys(row) : columns.replace(/\s/g, '').split(/,(?![^(]*\))/)
  return structuredClone(Object.fromEntries(wanted.map((item) => selected(row, item))))
}

function insertRows(table: string, rows: Row[], skipsRepeated: boolean): Row[] | null {
  const isRepeated = (row: Row) => table === 'saved_report_shares' && peopleOf(row.report_id).includes(row.user_id)
  const added = rows.filter((row) => !(skipsRepeated && isRepeated(row)))
  if (added.some((row) => table === 'saved_report_shares' && (!owns(row.report_id) || row.user_id === ME || isRepeated(row)))) return null
  return added.map((values) => {
    const defaults = table === 'saved_reports' ? { id: `new-${tables[table].length}`, owner_id: ME, shared_with_all: false, updated_at: '2026-12-28T10:00:00Z' } : {}
    const row: Row = { ...defaults, ...structuredClone(values) }
    tables[table].push(row)
    if (table === 'saved_report_shares') effects.push(`added ${String(row.user_id)}`)
    return row
  })
}

function request(table: string) {
  let action: Action = 'select'
  let values: Row[] = []
  let skipsRepeated = false
  let columns: string | null = null
  let rowsWanted: 'all' | 'one' | 'one or none' = 'all'
  let isCounted = false
  const conditions: ((row: Row) => boolean)[] = []
  const orders: { column: string; isUp: boolean }[] = []

  function reachedRows(): Row[] | null {
    if (action === 'insert') return insertRows(table, values, skipsRepeated)
    const rows = tables[table].filter((row) => isReachable(table, action, row) && conditions.every((isMet) => isMet(row)))
    if (action === 'update') {
      rows.forEach((row) => Object.assign(row, structuredClone(values[0])))
      if (rows.length > 0 && 'shared_with_all' in values[0]) effects.push(`all managers: ${String(values[0].shared_with_all)}`)
    }
    if (action === 'delete') {
      tables[table] = tables[table].filter((row) => !rows.includes(row))
      if (table === 'saved_report_shares') rows.forEach((row) => effects.push(`removed ${String(row.user_id)}`))
    }
    return rows
  }
  function answer(): Answer {
    if (failing === `${table}.${action}`) return refused('XX000')
    if (values.some((row) => Object.keys(row).some((column) => !WRITABLE[table].includes(column)))) return refused('42501')
    const rows = reachedRows()
    if (!rows) return refused('42501')
    // As in Supabase, the count is null for whoever did not ask for it.
    const count = isCounted ? rows.length : null
    if (action === 'select') columns ??= '*'
    const sorted = [...rows].sort((a, b) => {
      const deciding = orders.find(({ column }) => a[column] !== b[column])
      return deciding ? (String(a[deciding.column]) < String(b[deciding.column]) === deciding.isUp ? -1 : 1) : 0
    })
    const data = columns === null ? null : sorted.map((row) => project(row, columns!))
    if (rowsWanted === 'all') return { data, error: null, count }
    if (rows.length > 1 || (rows.length === 0 && rowsWanted === 'one')) return refused('PGRST116')
    return { data: data?.[0] ?? null, error: null, count }
  }

  const write = (nextAction: Action, written: Row | Row[], options?: { count?: string }) => {
    action = nextAction
    isCounted = Boolean(options?.count)
    values = [written].flat()
    return steps
  }
  const only = (isMet: (row: Row) => boolean) => {
    conditions.push(isMet)
    return steps
  }
  const steps = {
    select: (wanted = '*', options?: { count?: string }) => {
      columns = wanted
      isCounted ||= Boolean(options?.count)
      return steps
    },
    insert: (rows: Row | Row[], options?: { count?: string }) => write('insert', rows, options),
    upsert: (rows: Row | Row[], options?: { ignoreDuplicates?: boolean; count?: string }) => {
      // Without ignoreDuplicates it is also an update, which nobody may do to a share.
      if (!options?.ignoreDuplicates) return write('insert', { notAllowed: true })
      skipsRepeated = true
      return write('insert', rows, options)
    },
    update: (row: Row, options?: { count?: string }) => write('update', row, options),
    delete: (options?: { count?: string }) => write('delete', [], options),
    eq: (column: string, value: unknown) => only((row) => row[column] === value),
    neq: (column: string, value: unknown) => only((row) => row[column] !== value),
    in: (column: string, list: unknown[]) => only((row) => list.includes(row[column])),
    not: (column: string, _in: string, list: string) => only((row) => !list.replace(/[()"]/g, '').split(',').includes(String(row[column]))),
    order: (column: string, options?: { ascending?: boolean }) => {
      orders.push({ column, isUp: options?.ascending ?? true })
      return steps
    },
    single: () => {
      rowsWanted = 'one'
      return steps
    },
    maybeSingle: () => {
      rowsWanted = 'one or none'
      return steps
    },
    // oxlint-disable-next-line unicorn/no-thenable -- a Supabase request runs when it is awaited.
    then: (done: (value: Answer) => unknown, fail: (reason: unknown) => unknown) => Promise.resolve().then(answer).then(done, fail),
  }
  return steps
}

vi.mock('../supabase', () => ({ supabase: { from: (table: string) => request(table), rpc: (name: string) => request(name) } }))

// ---- What is in it ----

const vocab: ReportVocab = { eventTypes: ['תאונה'], districts: ['צפון'], vehicleKinds: ['אופנוע'] }
const events = { id: 'sum', label: 'סיכום', filters: [], measures: ['events'] }
const fuel = { id: 'fuel', label: 'צריכת דלק', filters: [], measures: ['fuel'] }
const savedData = { kind: 'flexible', title: 'דוח', period: 'this_month', filters: [], queries: [events], askedNumbers: [] }
const shown: Report = {
  data: { kind: 'table', title: 'אירועים', period: 'this_month', filters: [], queries: [{ id: 'sum', label: 'סיכום', filters: [], measures: ['events'] }] },
  page: '<h1>אירועים</h1>',
  asked: ['תראה לי את דנה מעל 1,250 ק״מ', 'רק 40 הראשונים'],
}
const reportRow = (id: string, owner_id: string, day: string, more: Row = {}): Row => ({
  id, owner_id, title: `דוח ${id}`, data: savedData, page: '<p>דף</p>', shared_with_all: false, created_at: '2026-12-01T00:00:00Z', updated_at: `2026-12-${day}T00:00:00Z`, ...more,
})
const share = (report_id: string, user_id: string): Row => ({ report_id, user_id })
const role = (user_id: string, name: string): Row => ({ user_id, role: name })
const profile = (id: string, full_name: string | null, callsign: string | null = null): Row => ({ id, full_name, callsign })

beforeEach(() => {
  effects = []
  failing = ''
  columnsSent = new Set()
  tables = {
    profiles: [profile('tamar', 'תמר'), profile(ME, 'משה'), profile('dana', 'דנה'), profile('gone', 'גיל'), profile('avi', 'אבי'), profile('lead', 'בני')],
    report_people_roles: [role('tamar', 'admin'), role(ME, 'admin'), role('dana', 'admin'), role('avi', 'admin'), role('gone', 'responder'), role('lead', 'shift_lead')],
    saved_reports: [
      reportRow('mine', ME, '10', { data: { ...savedData, kind: 'table' } }),
      reportRow('danaToAll', 'dana', '20', { shared_with_all: true }),
      reportRow('danaPrivate', 'dana', '25'),
      reportRow('goneToMe', 'gone', '05'),
    ],
    saved_report_shares: [share('mine', 'avi'), share('mine', 'dana'), share('goneToMe', ME), share('goneToMe', 'tamar')],
  }
})

const open = (data: unknown, known = vocab) => reportFromSaved({ title: 'השם בטבלה', data, page: '<p>דף</p>' }, known)

/** The system when it still knew, or knows again, what `vocab` does not. */
const fullVocab: ReportVocab = { ...vocab, eventTypes: ['תאונה', 'חילוץ'], districts: ['צפון', 'דרום'] }
const filter = (field: string, value: string) => ({ field, op: 'is', values: [value] })
const [north, south] = [filter('district', 'צפון'), filter('district', 'דרום')]
const [accidents, rescues] = [filter('type', 'תאונה'), filter('type', 'חילוץ')]
const dana = filter('lead', 'דנה')
/** What each query really counts, with the filters and dates it gets from the report. */
const counted = ({ data }: Report) => resolveQueries(data, '2026-12-28').sort((a, b) => a.id.localeCompare(b.id))

describe('what is written for a report', () => {
  it("keeps the numbers the manager wrote, and none of the manager's words", () => {
    const row = savedRow(shown)
    const { askedNumbers, ...data } = row.data as Row & { askedNumbers: string[] }
    expect(askedNumbers.map((number) => number.replace(/,/g, ''))).toEqual(['1250', '40'])
    expect(data).toEqual(shown.data)
    expect([row.title, row.page]).toEqual(['אירועים', shown.page])
    expect(JSON.stringify(row)).not.toMatch(/דנה|הראשונים/)
  })
  it('writes which queries are missing, and only when there are any', () => {
    const missing = [{ id: 'fuel', label: 'צריכת דלק', query: fuel }]
    expect(savedRow({ ...shown, missing }).data).toEqual({ ...(savedRow(shown).data as Row), missing })
    for (const none of [undefined, []]) expect(savedRow({ ...shown, missing: none }).data).not.toHaveProperty('missing')
  })
  it('does not forget a missing query when the report is saved again', () => {
    const opened = open({ ...savedData, queries: [events, fuel] })
    const again = reportFromSaved(savedRow(opened), vocab)
    expect(again.missing).toEqual([{ id: 'fuel', label: 'צריכת דלק', query: fuel }])
    expect(again.data).toEqual(opened.data)
  })
  it('opens as the same report, with the same numbers allowed on its page, however many times it is saved', () => {
    const once = reportFromSaved(savedRow(shown), vocab)
    const twice = reportFromSaved(savedRow(once), vocab)
    for (const opened of [once, twice]) {
      expect(opened).toMatchObject({ data: shown.data, page: shown.page })
      expect(opened.missing).toBeUndefined()
      expect(knownNumbers(opened, {}, [])).toEqual(knownNumbers(shown, {}, []))
    }
  })
})

describe('opening a saved report', () => {
  it('opens without a query that no longer exists, and names it', () => {
    const report = open({ ...savedData, queries: [events, fuel] })
    expect(report.data.queries).toEqual([events])
    expect(report.missing).toEqual([{ id: 'fuel', label: 'צריכת דלק', query: fuel }])
    expect(report.page).toBe('<p>דף</p>')
  })
  it.each([
    ['a filter value was removed from the system', { filters: [{ field: 'district', op: 'is', values: ['שלוחה שנסגרה'] }] }],
    ['the period is not known', { period: 'next_century' }],
    ['the dates do not exist', { period: undefined, from: '2026-13-01', to: '2026-13-02' }],
  ])('counts nothing when %s, and the query takes along what the report lost', (_, broken) => {
    const report = open({ ...savedData, ...broken })
    expect(report.data.queries).toEqual([])
    expect(report.missing).toEqual([{ id: 'sum', label: 'סיכום', query: { ...events, ...broken } }])
  })
  it('leaves on the report the half of its scope that is still good', () => {
    const ownFilter = { ...events, filters: [accidents] }
    const lostFilters = open({ ...savedData, period: 'last_month', filters: [south], queries: [ownFilter] })
    expect(lostFilters.data).toMatchObject({ period: 'last_month', filters: [], queries: [] })
    expect(lostFilters.missing?.[0].query).toEqual({ ...ownFilter, filters: [south, accidents] })
    const lostDates = open({ ...savedData, period: 'next_century', filters: [north], queries: [ownFilter] })
    expect(lostDates.data).toMatchObject({ filters: [north], queries: [] })
    expect(lostDates.missing?.[0].query).toEqual({ ...ownFilter, period: 'next_century' })
  })
  it('does not put the lost dates of the report on a query with dates of its own', () => {
    const queries = [{ ...events, period: 'last_week' }, { ...events, id: 'fixed', from: '2026-12-01', to: '2026-12-05' }]
    const { missing } = open({ ...savedData, period: 'next_century', queries })
    expect(missing?.map(({ query }) => query)).toEqual(queries)
  })
  it.each([
    ['measure', { measures: ['events', 'fuel'] }],
    ['column', { measures: undefined, rows: 'events', columns: ['date', 'fuel'] }],
    ['split', { by: 'district', split: 'fuel' }],
  ])('puts aside the whole query when one %s of it is refused, and opens the others', (_, more) => {
    const partly = { ...events, id: 'partly', ...more }
    const report = open({ ...savedData, queries: [partly, events] })
    expect(report.data.queries).toEqual([events])
    expect(report.missing).toEqual([{ id: 'partly', label: 'סיכום', query: partly }])
  })
  it('joins the queries that were missing before with those missing now, each id once', () => {
    const { missing } = open({ ...savedData, queries: [events, fuel, fuel], missing: [{ id: 'fuel', label: 'צריכת דלק' }, { id: 'cost', label: 'עלות' }] })
    expect(missing).toHaveLength(2)
    expect(missing).toEqual(expect.arrayContaining([{ id: 'fuel', label: 'צריכת דלק', query: fuel }, expect.objectContaining({ id: 'cost', label: 'עלות' })]))
  })
  it('does not call a query missing when it is a real one again', () => {
    const report = open({ ...savedData, missing: [{ id: 'sum', label: 'סיכום ישן' }] })
    expect(report.data.queries).toEqual([events])
    expect(report.missing).toBeUndefined()
  })
  it('names a missing query by its id when it has no text for a label', () => {
    const { missing } = open({ ...savedData, queries: [{ ...fuel, label: 7 }], missing: [{ id: 'cost' }] })
    expect(missing).toHaveLength(2)
    expect(missing).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'fuel', label: 'fuel' }), expect.objectContaining({ id: 'cost', label: 'cost' })]))
  })
  it('takes the title from the row', () => {
    expect(open(savedData).data.title).toBe('השם בטבלה')
  })
  it.each([
    ['nothing', null],
    ['a text', 'data'],
    ['a list', [events]],
    ['queries that are not a list', { queries: 'sum', missing: 'fuel', askedNumbers: '1250' }],
    ['queries without a usable id', { queries: [null, 7, { label: 'בלי' }, { ...fuel, id: 5 }], missing: [null, 7, { label: 'בלי' }, { id: 5, label: 'מספר' }], askedNumbers: [null, 7, {}] }],
  ])('opens an empty report from %s', (_, data) => {
    const report = open(data)
    expect(report).toMatchObject({ data: { title: 'השם בטבלה', filters: [], queries: [] }, page: '<p>דף</p>', asked: [] })
    expect(report.missing).toBeUndefined()
  })
  it('takes only texts that are a number from the saved numbers', () => {
    const askedNumbers = [7, '1250', null, { a: 1 }, 'דנה', 'מעל 300', '', '12.5', '40']
    expect(open({ ...savedData, askedNumbers }).asked).toEqual(['1250', '12.5', '40'])
  })
})

describe('a report that was saved while the system did not know a part of it', () => {
  const late = (filters: object[]) => ({ id: 'late', label: 'מאוחר', query: { id: 'late', label: 'מאוחר', filters, measures: ['events'] } })

  it.each([
    ['a filter of one query', { queries: [events, { ...events, id: 'south', filters: [south] }] }],
    ['a filter of the report', { filters: [accidents, south], queries: [events, { ...events, id: 'own', filters: [north] }] }],
    ['a filter of the report, with other dates in one query', { period: 'last_month', filters: [south], queries: [events, { ...events, id: 'own', period: 'last_week' }] }],
    ['a filter of the report, after a query was put aside for its own filter', { filters: [south], missing: [late([rescues])] }],
    ['a filter of the report, when a query that was put aside is known again', { filters: [south], missing: [late([])] }],
  ])('counts the same as at first once it is known again: %s', (_, parts) => {
    const saved = { ...savedData, ...parts }
    const whileUnknown = open(saved)
    expect(whileUnknown.missing).not.toBeUndefined()
    const again = reportFromSaved(savedRow(whileUnknown), fullVocab)
    expect(again.missing).toBeUndefined()
    expect(counted(again)).toEqual(counted(open(saved, fullVocab)))
  })
  it('counts nothing without a filter of the report, also not a query that was put aside before', () => {
    const report = open({ ...savedData, filters: [south], missing: [late([])] })
    expect(report.data.queries).toEqual([])
    expect(report.missing?.map(({ id }) => id).sort()).toEqual(['late', 'sum'])
  })
  it('never counts a query whose report had filters that cannot be read', () => {
    const opened = open({ ...savedData, filters: 'דרום' })
    const again = reportFromSaved(savedRow(opened), fullVocab)
    for (const report of [opened, again]) {
      expect(report.data.queries).toEqual([])
      expect(report.missing).toMatchObject([{ id: 'sum' }])
    }
  })
})

describe('a filter by a name that nobody has now', () => {
  const byDana = { ...events, id: 'byDana', filters: [accidents, dana] }

  it('puts aside only the queries that filter by it, next to those that were missing before', () => {
    const report = withoutName(open({ ...savedData, filters: [north], queries: [events, byDana, fuel] }), 'דנה')
    expect(report.data).toMatchObject({ filters: [north], queries: [events] })
    expect(report.missing).toHaveLength(2)
    expect(report.missing).toEqual(expect.arrayContaining([{ id: 'fuel', label: 'צריכת דלק', query: fuel }, { id: 'byDana', label: 'סיכום', query: byDana }]))
  })
  it('puts aside every query when the report filters by it, and each takes the filters along', () => {
    const report = withoutName(open({ ...savedData, filters: [north, dana], queries: [events, { ...events, id: 'own', filters: [accidents] }] }), 'דנה')
    expect(report.data).toMatchObject({ period: 'this_month', filters: [], queries: [] })
    expect(report.missing?.map(({ query }) => query)).toEqual([
      { ...events, filters: [north, dana] },
      { ...events, id: 'own', filters: [north, dana, accidents] },
    ])
  })
  it('counts the same as at first when somebody has the name again, also a query that was missing before', () => {
    const saved = { ...savedData, filters: [dana], queries: [events, { ...events, id: 'south', filters: [south] }] }
    const again = reportFromSaved(savedRow(withoutName(open(saved), 'דנה')), fullVocab)
    expect(counted(again)).toEqual(counted(open(saved, fullVocab)))
  })
  it('keeps every query when none filters by it', () => {
    const report = open({ ...savedData, filters: [north], queries: [events, byDana] })
    expect(withoutName(report, 'אבי').data).toEqual(report.data)
  })
})

describe('reading', () => {
  it('lists the managers by name, and nobody else', async () => {
    await expect(readManagers()).resolves.toEqual([{ id: 'avi', name: 'אבי' }, { id: 'dana', name: 'דנה' }, { id: ME, name: 'משה' }, { id: 'tamar', name: 'תמר' }])
  })
  it('shows a manager without a full name by call sign, in the list of managers and as an owner', async () => {
    tables.profiles = tables.profiles.map((row) => (row.id === 'dana' ? profile('dana', null, 'צפון 12') : row))
    const managers = await readManagers()
    expect(managers.map(({ name }) => name)).toEqual(['אבי', 'משה', 'צפון 12', 'תמר'])
    const fromDana = (await readSavedReports(ME)).find(({ id }) => id === 'danaToAll')
    expect(fromDana?.ownerName).toBe('צפון 12')
  })
  it('lists my reports and those shared with me, newest first', async () => {
    const reports = await readSavedReports(ME)
    expect(reports.map(({ id }) => id)).toEqual(['danaToAll', 'mine', 'goneToMe'])
    expect(reports[1]).toEqual({
      id: 'mine', title: 'דוח mine', kind: 'table', ownerId: ME, ownerName: 'משה', isMine: true, isAbandoned: false,
      sharing: { withAll: false, managerIds: expect.toSatisfy((ids: string[]) => [...ids].sort().join() === 'avi,dana') }, updatedAt: '2026-12-10T00:00:00Z',
    })
    expect(reports[0]).toMatchObject({ kind: 'flexible', ownerName: 'דנה', isMine: false, isAbandoned: false, sharing: { withAll: true, managerIds: [] } })
  })
  it('names an owner who is no longer a manager, and does not say who else got the report', async () => {
    const abandoned = (await readSavedReports(ME)).find(({ id }) => id === 'goneToMe')
    expect(abandoned).toMatchObject({ ownerName: 'גיל', isMine: false, isAbandoned: true, sharing: { withAll: false, managerIds: [] } })
  })
  it('does not load the pages for the list', async () => {
    await readSavedReports(ME)
    expect(columnsSent).toContain('title')
    expect(columnsSent).not.toContain('page')
  })
  it('reads one report, and null for one that is deleted or not shared with me', async () => {
    await expect(readSavedReport('danaToAll')).resolves.toEqual({ title: 'דוח danaToAll', data: savedData, page: '<p>דף</p>' })
    await expect(readSavedReport('danaPrivate')).resolves.toBeNull()
    await expect(readSavedReport('deleted')).resolves.toBeNull()
  })
  it('does not take a failure for an empty list or for a deleted report', async () => {
    failing = 'saved_reports.select'
    await expect(readSavedReports(ME)).rejects.toThrow()
    await expect(readSavedReport('mine')).rejects.toThrow()
  })
  it('reads with whom my report is shared now, also after it changed', async () => {
    const { withAll, managerIds } = await readSharing('mine')
    expect([withAll, managerIds.sort()]).toEqual([false, ['avi', 'dana']])
    await shareReport('mine', { withAll: true, managerIds: [] })
    await expect(readSharing('mine')).resolves.toEqual({ withAll: true, managerIds: [] })
  })
  it.each(['saved_reports.select', 'saved_report_shares.select'])('does not take a failure for a report that is not shared (%s)', async (action) => {
    failing = action
    await expect(readSharing('mine')).rejects.toBeInstanceOf(ReportError)
  })
  it.each(['report_people_roles.select', 'profiles.select'])('does not take a failure for a system without managers (%s)', async (action) => {
    failing = action
    await expect(readManagers()).rejects.toThrow()
  })
  it('never calls a report abandoned because the managers could not be read', async () => {
    failing = 'report_people_roles.select'
    const reports = await readSavedReports(ME).catch(() => [])
    expect(reports.filter(({ isAbandoned }) => isAbandoned)).toEqual([])
  })
})

describe('saving', () => {
  it('makes a new private row of mine, and returns its id', async () => {
    const id = await saveReport(null, shown)
    expect(report(id)).toMatchObject({ owner_id: ME, shared_with_all: false, ...savedRow(shown) })
    expect(tables.saved_reports).toHaveLength(5)
  })
  it('updates my row, and leaves who sees it as it was', async () => {
    report('mine')!.shared_with_all = true
    await expect(saveReport('mine', shown)).resolves.toBe('mine')
    expect(report('mine')).toMatchObject({ ...savedRow(shown), shared_with_all: true })
    expect(peopleOf('mine')).toEqual(['avi', 'dana'])
    expect(tables.saved_reports).toHaveLength(4)
  })
  it.each([
    ['was deleted', 'deleted'],
    ['belongs to someone else', 'danaToAll'],
  ])('fails when the row %s, and writes nothing instead', async (_, id) => {
    const before = structuredClone(tables)
    await expect(saveReport(id, shown)).rejects.toBeInstanceOf(ReportError)
    expect(tables).toEqual(before)
  })
  it('says that the report is gone when it was deleted', async () => {
    await expect(saveReport('deleted', shown)).rejects.toMatchObject({ details: { isGone: true } })
  })
  it.each([[null, 'saved_reports.insert'], ['mine', 'saved_reports.update']])('says so when the database fails, and not that the report is gone (%s)', async (id, action) => {
    failing = action
    const problem = await saveReport(id, shown).catch((error: unknown) => error)
    expect(problem).toBeInstanceOf(ReportError)
    expect((problem as ReportError).details.isGone).toBeFalsy()
  })
  it("saves a receiver's change as a new report, and never touches the original", async () => {
    const original = structuredClone(report('danaToAll'))
    const opened = reportFromSaved((await readSavedReport('danaToAll'))!, vocab)
    const saved = savedAfterChange({ id: 'danaToAll', isMine: false, ownerName: 'דנה', sharing: { withAll: true, managerIds: [] }, report: opened })
    const newId = await saveReport(saved?.id ?? null, { ...opened, page: '<h1>שלי</h1>' })
    expect(report('danaToAll')).toEqual(original)
    expect(report(newId)).toMatchObject({ owner_id: ME, page: '<h1>שלי</h1>', shared_with_all: false })
  })
})

describe('sharing', () => {
  const fromAll = () => (report('mine')!.shared_with_all = true)

  it('takes access away first, then changes "all managers", then gives access, and leaves who stays alone', async () => {
    fromAll()
    await shareReport('mine', { withAll: false, managerIds: ['dana', 'tamar'] })
    expect(effects).toEqual(['removed avi', 'all managers: false', 'added tamar'])
    expect(peopleOf('mine')).toEqual(['dana', 'tamar'])
    expect(report('mine')!.shared_with_all).toBe(false)
  })
  it('removes the individual shares when all managers get it', async () => {
    await shareReport('mine', { withAll: true, managerIds: ['dana'] })
    expect([peopleOf('mine'), report('mine')!.shared_with_all]).toEqual([[], true])
    expect(effects.at(-1)).toBe('all managers: true')
  })
  it('makes a report private again', async () => {
    fromAll()
    await shareReport('mine', { withAll: false, managerIds: [] })
    expect([peopleOf('mine'), report('mine')!.shared_with_all]).toEqual([[], false])
  })
  it('touches no other report', async () => {
    tables.saved_reports.push(reportRow('other', ME, '11'))
    tables.saved_report_shares.push(share('other', 'avi'))
    await shareReport('mine', { withAll: false, managerIds: [] })
    expect(peopleOf('other')).toEqual(['avi'])
    expect(peopleOf('goneToMe')).toEqual([ME, 'tamar'])
  })
  it.each([
    ['taking access away', 'saved_report_shares.delete', []],
    ['changing "all managers"', 'saved_reports.update', ['removed avi']],
    ['giving access', 'saved_report_shares.insert', ['removed avi', 'all managers: false']],
  ])('stops where it failed: %s', async (_, action, done) => {
    fromAll()
    failing = action
    await expect(shareReport('mine', { withAll: false, managerIds: ['dana', 'tamar'] })).rejects.toBeInstanceOf(ReportError)
    expect(effects).toEqual(done)
  })
  it.each<[string, string, Sharing]>([
    ["someone else's report with a manager", 'danaToAll', { withAll: false, managerIds: ['tamar'] }],
    ["someone else's report with all", 'danaToAll', { withAll: true, managerIds: [] }],
    ["someone else's report with nobody", 'danaToAll', { withAll: false, managerIds: [] }],
    ['a deleted report with all', 'deleted', { withAll: true, managerIds: [] }],
  ])('says that it failed to share %s, and changes nothing', async (_, id, sharing) => {
    const before = structuredClone(tables)
    await expect(shareReport(id, sharing)).rejects.toBeInstanceOf(ReportError)
    expect(tables).toEqual(before)
  })
})

describe('deleting', () => {
  it.each(['mine', 'goneToMe'])('deletes my report, or one whose owner is no longer a manager (%s)', async (id) => {
    await deleteSavedReport(id)
    expect(report(id)).toBeUndefined()
    expect(tables.saved_reports).toHaveLength(3)
  })
  it.each(['danaToAll', 'deleted'])('fails when nothing was deleted (%s)', async (id) => {
    await expect(deleteSavedReport(id)).rejects.toBeInstanceOf(ReportError)
    expect(tables.saved_reports).toHaveLength(4)
  })
  it('says so when the database fails', async () => {
    failing = 'saved_reports.delete'
    await expect(deleteSavedReport('mine')).rejects.toBeInstanceOf(ReportError)
  })
})
