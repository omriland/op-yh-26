import { describe, expect, it } from 'vitest'
import type { ResolvedQuery } from '../../../supabase/functions/_shared/reportQueries'
import { computedData, filterText, listData, recordsBehind, showRange, skippedFilters, withMissing } from './pageData'
import type { GroupData, PageData, QueryAnswer } from './pageData'

const query = (more: Partial<ResolvedQuery>): ResolvedQuery => ({
  id: 'q', label: 'שם', filters: [], from: '2026-12-01', to: '2026-12-28', measures: ['events'], ...more,
})
const answer = (cells: QueryAnswer['cells'], more: Partial<QueryAnswer> = {}): QueryAnswer => ({ cells, previous: null, ...more })
const group = (more: Partial<ResolvedQuery>, cells: QueryAnswer['cells'] = [], extra: Partial<QueryAnswer> = {}) =>
  computedData(query(more), answer(cells, extra), {}) as GroupData
const keys = (data: GroupData) => data.rows.map((row) => row.key)

describe('periods and parts with nothing in them', () => {
  it('shows every day of the range, with 0 on the days with nothing', () => {
    const data = group({ by: 'day', from: '2026-12-30', to: '2027-01-02' }, [['2026-12-31', '', 'events', 4]])
    expect(data.rows.map((row) => [row.label, row.values[0]])).toEqual([['30.12', 0], ['31.12', 4], ['01.01', 0], ['02.01', 0]])
  })
  it('marks a first or last week that the range cuts', () => {
    // Weeks run Sunday to Saturday: 29.11, 06.12, 13.12. The range is Tuesday 01.12 to Saturday 19.12.
    const data = group({ by: 'week', from: '2026-12-01', to: '2026-12-19' })
    expect(data.rows.map((row) => [row.date, row.partial ?? false])).toEqual([['2026-11-29', true], ['2026-12-06', false], ['2026-12-13', false]])
  })
  it('marks a last week or month that the range cuts at its end', () => {
    // 06.12.2026 is a Sunday. The range ends on Wednesday 16.12, inside the week of 13.12.
    const weeks = group({ by: 'week', from: '2026-12-06', to: '2026-12-16' })
    expect(weeks.rows.map((row) => [row.date, row.partial ?? false])).toEqual([['2026-12-06', false], ['2026-12-13', true]])
    const months = group({ by: 'month', from: '2026-11-01', to: '2027-01-15' })
    expect(months.rows.map((row) => row.partial ?? false)).toEqual([false, false, true])
  })
  it('names months with their year', () => {
    expect(group({ by: 'month', from: '2026-11-01', to: '2027-01-31' }).rows.map((row) => row.label)).toEqual(['11.2026', '12.2026', '01.2027'])
  })
  it('shows all 24 hours, all seven days and all four parts of the day', () => {
    expect(keys(group({ by: 'hour' }))).toHaveLength(24)
    expect(group({ by: 'weekday' }).rows.map((row) => row.label)).toEqual(['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'])
    expect(keys(group({ by: 'part_of_day' }))).toEqual(['night', 'morning', 'noon', 'evening'])
  })
  it('puts the unknown hour last, and only when there is one', () => {
    const data = group({ by: 'hour' }, [['', '', 'events', 2], ['05', '', 'events', 1]])
    expect(data.rows).toHaveLength(25)
    expect(data.rows.at(-1)).toMatchObject({ label: 'לא ידוע', values: [2] })
    expect(data.rows[5]).toMatchObject({ label: '05:00', values: [1] })
  })
  it('shows the hours of a night filter in the order of the night', () => {
    const data = group({ by: 'hour', filters: [{ field: 'hours', op: 'is', values: ['22:00', '06:00'] }] })
    expect(keys(data)).toEqual(['22', '23', '00', '01', '02', '03', '04', '05'])
  })
  it('includes the last hour of a range that ends in its middle', () => {
    const data = group({ by: 'hour', filters: [{ field: 'hours', op: 'is', values: ['08:00', '10:30'] }] })
    expect(keys(data)).toEqual(['08', '09', '10'])
  })
  it('keeps a weekend day with nothing, next to the one with events', () => {
    const data = group({ by: 'weekday', filters: [{ field: 'weekday', op: 'is', values: ['5', '6'] }] }, [['5', '', 'events', 3]])
    expect(data.rows.map((row) => [row.label, row.values[0]])).toEqual([['שישי', 3], ['שבת', 0]])
  })
  it('adds no empty hours when a filter takes hours out', () => {
    const data = group({ by: 'hour', filters: [{ field: 'hours', op: 'is_not', values: ['22:00', '06:00'] }] }, [['10', '', 'events', 2]])
    expect(keys(data)).toEqual(['10'])
  })
  it('keeps only the weekdays that every weekday filter leaves in', () => {
    const data = group({
      by: 'weekday',
      filters: [{ field: 'weekday', op: 'is', values: ['4', '5', '6'] }, { field: 'weekday', op: 'is_not', values: ['5'] }],
    })
    expect(keys(data)).toEqual(['4', '6'])
  })
  it('does not show a weekday that the filter took out', () => {
    const data = group({ by: 'weekday', filters: [{ field: 'weekday', op: 'is_not', values: ['6'] }] }, [['0', '', 'events', 1]])
    expect(keys(data)).not.toContain('6')
  })
})

describe('grouped numbers', () => {
  it('orders people and places from high to low, with their names', () => {
    const data = computedData(
      query({ by: 'lead' }),
      answer([['a', '', 'events', 2], ['b', '', 'events', 7], ['c', '', 'events', 1], ['', '', 'events', 3]]),
      { a: ['דנה', null], b: [null, 'ברק 2'] },
    ) as GroupData
    expect(data.rows.map((row) => [row.label, row.values[0]])).toEqual([['ברק 2', 7], ['לא ידוע', 3], ['דנה', 2], ['לא ידוע', 1]])
    expect(data.total).toBe(4)
  })
  it('orders people with the same number by their names in Hebrew', () => {
    const data = computedData(
      query({ by: 'lead' }),
      answer([['a', '', 'events', 2], ['b', '', 'events', 2], ['c', '', 'events', 2]]),
      { a: ['תמר', null], b: ['אבי', null], c: ['משה', null] },
    ) as GroupData
    expect(data.rows.map((row) => row.label)).toEqual(['אבי', 'משה', 'תמר'])
  })
  it('keeps the limit and still says how many there are', () => {
    const data = group({ by: 'road', limit: 2 }, [['1', '', 'events', 5], ['2', '', 'events', 9], ['4', '', 'events', 1]])
    expect(keys(data)).toEqual(['2', '1'])
    expect(data.total).toBe(3)
  })
  it('takes the value of a split row from the rows without the split, not from adding its parts', () => {
    const data = group(
      { by: 'district', split: 'type' },
      [['צפון', 'תאונה', 'events', 2], ['צפון', 'תקוע', 'events', 5], ['דרום', 'תאונה', 'events', 1]],
      { rowTotals: [['צפון', '', 'events', 6], ['דרום', '', 'events', 1]] },
    )
    expect(data.series).toEqual(['תקוע', 'תאונה'])
    expect(data.rows.map((row) => [row.label, row.values, row.parts])).toEqual([['צפון', [6], [5, 2]], ['דרום', [1], [0, 1]]])
  })
})

describe('totals and comparisons', () => {
  const previous = { from: '2026-11-01', to: '2026-11-28' }

  it('gives each measure its value and the one before, 0 when nothing happened', () => {
    const data = computedData(query({ measures: ['events', 'open'], previous }), answer([['', '', 'events', 12]], { previous: [['', '', 'open', 3]] }), {})
    expect(data).toMatchObject({ values: { events: 12, open: 0 }, previous: { events: 0, open: 3 }, previousText: '01.11 עד 28.11' })
  })
  it('gives no number to compare with when there is no earlier period', () => {
    expect(computedData(query({}), answer([['', '', 'events', 12]]), {})).toMatchObject({ previous: { events: null }, previousText: '' })
  })
})

describe('notes and words', () => {
  it('writes one day once, and a range day first', () => {
    expect(showRange({ from: '2026-12-05', to: '2026-12-05' })).toBe('05.12.2026')
    expect(showRange({ from: '2026-12-01', to: '2026-12-05' })).toBe('01.12.2026 עד 05.12.2026')
  })
  it('says which filters did not reach shifts, once', () => {
    const narrowed = query({ measures: ['events', 'shifts'], filters: [{ field: 'district', op: 'is', values: ['צפון'] }, { field: 'weekday', op: 'is', values: ['0'] }] })
    expect(skippedFilters([narrowed, { ...narrowed, id: 'b' }])).toEqual(['משמרות: בלי הסינון לפי שלוחה'])
    expect(skippedFilters([query({ filters: narrowed.filters })])).toEqual([])
  })
  it('words a filter and its opposite', () => {
    expect(filterText({ field: 'district', op: 'is', values: ['צפון', 'דרום'] })).toBe('שלוחה: צפון או דרום')
    expect(filterText({ field: 'district', op: 'is_not', values: ['צפון', 'דרום'] })).toBe('שלוחה: לא צפון ולא דרום')
    expect(filterText({ field: 'hours', op: 'is_not', values: ['22:00', '06:00'] })).toBe('שעות: לא 22:00 עד 06:00')
    expect(filterText({ field: 'role', op: 'is', values: ['shift_lead'] })).toBe('הרשאה: אחמ״ש')
  })
  it('writes the records of a list as a person reads them', () => {
    const data = listData(query({ rows: 'events', columns: ['date', 'status', 'km', 'road'], limit: 5 }), 'events',
      [{ id: '1', date: '2026-12-03', status: 'open', km: 0, road: null }], 40)
    expect(data.names).toEqual(['תאריך', 'מצב תיעוד', 'ק״מ', 'כביש'])
    expect(data.rows).toEqual([{ values: ['03.12.2026', 'ממתין לתיעוד', 0, ''] }])
    expect(data.total).toBe(5)
  })
})

describe('the records behind a clicked number', () => {
  const split = query({ id: 's', by: 'district', split: 'type' })
  const data = {
    s: computedData(split, answer([['צפון', 'תאונה', 'events', 2]], { rowTotals: [['צפון', '', 'events', 2]] }), {}),
  }

  it('finds the row and the part of a split', () => {
    expect(recordsBehind('s.0.0', [split], data)).toMatchObject({ key: 'צפון', part: 'תאונה', measure: 'events', source: 'events' })
    expect(recordsBehind('s.0', [split], data)).toMatchObject({ key: 'צפון', part: null })
  })
  it('opens the measure that was clicked in a group without a split', () => {
    const byLead = query({ id: 'byLead', by: 'lead', measures: ['events', 'shifts'] })
    const shown = { byLead: computedData(byLead, answer([['a', '', 'events', 2], ['a', '', 'shifts', 1]]), { a: ['דנה', null] }) }
    expect(recordsBehind('byLead.0.1', [byLead], shown)).toMatchObject({ measure: 'shifts', source: 'shifts', key: 'a', part: null, title: 'דנה, משמרות' })
    expect(recordsBehind('byLead.0.0', [byLead], shown)).toMatchObject({ measure: 'events', source: 'events', key: 'a' })
  })
  it('opens the records of the total that was clicked, and nothing for a total it does not have', () => {
    const sum = query({ id: 'sum', measures: ['events', 'shifts'] })
    const shown = { sum: computedData(sum, answer([]), {}) }
    expect(recordsBehind('sum.shifts', [sum], shown)).toMatchObject({ measure: 'shifts', source: 'shifts', key: null, part: null, title: 'משמרות' })
    for (const path of ['sum.media', 'sum.fuel', 'sum.constructor', 'sum']) expect(recordsBehind(path, [sum], shown), path).toBeNull()
  })
  it('ignores a path the page made up', () => {
    for (const path of ['x.0.0', '__proto__.0', 'constructor', 's.9', 's.0.9', 's.label']) expect(recordsBehind(path, [split], data), path).toBeNull()
  })
})

describe('what a limit and the first day with data leave out', () => {
  const byLead = [['a', '', 'events', 40], ['b', '', 'events', 35], ['c', '', 'events', 25]] as QueryAnswer['cells']
  it('takes the whole from the count without a division, because one event can be in several rows', () => {
    // Ten events with three volunteers each: the rows add up to 30.
    const cells = [['a', '', 'events', 10], ['b', '', 'events', 10], ['c', '', 'events', 10]] as QueryAnswer['cells']
    const data = group({ by: 'responder', limit: 1 }, cells, { whole: [['', '', 'events', 10]] })
    expect([keys(data), data.total, data.whole, data.rowsSum, data.overlapping]).toEqual([['a'], 3, [10], [30], [0]])
  })
  it('does not take the rounding of hours for an overlap', () => {
    // 4.25 hours twice is 8.5, and each row is rounded to 4.3.
    const cells = [['morning', '', 'shift_hours', 4.3], ['midday', '', 'shift_hours', 4.3]] as QueryAnswer['cells']
    expect(group({ by: 'shift_kind', measures: ['shift_hours'] }, cells, { whole: [['', '', 'shift_hours', 8.5]] }).overlapping).toEqual([])
  })
  it('says which measures are averages', () => {
    expect(group({ by: 'type', measures: ['events', 'avg_minutes'] }).averages).toEqual([1])
  })
  it('keeps the days in order when a night brings in a day that the filter took out', () => {
    // Friday at 02:00 belongs to the night of Thursday, and its row is Friday.
    const filters: ResolvedQuery['filters'] = [{ field: 'weekday', op: 'is_not', values: ['5'] }, { field: 'hours', op: 'is', values: ['22:00', '06:00'] }]
    expect(keys(group({ by: 'weekday', filters }, [['5', '', 'events', 1]]))).toEqual(['0', '1', '2', '3', '4', '5', '6'])
  })
  it('keeps the latest weeks, and the largest of anything else', () => {
    // The Sundays from 29.11 to 27.12.
    const weeks = group({ by: 'week', from: '2026-11-29', to: '2026-12-28', limit: 2 })
    expect(keys(weeks)).toEqual(['2026-12-20', '2026-12-27'])
    expect(keys(group({ by: 'lead', limit: 2 }, byLead))).toEqual(['a', 'b'])
  })
  it('starts on the first day the system has data for, 29.10.2026, and marks that month as partial', () => {
    const months = group({ by: 'month', from: '2026-01-01', to: '2026-12-31' })
    expect(months.rows.map((row) => [row.date, row.partial ?? false])).toEqual([['2026-10-01', true], ['2026-11-01', false], ['2026-12-01', false]])
  })
})

describe('withMissing', () => {
  const sum = computedData(query({ id: 'sum' }), answer([['', '', 'events', 12]]), {})
  const fuel = { id: 'fuel', label: 'צריכת דלק', query: { id: 'fuel', measures: ['fuel'] } }

  it('adds the missing queries by name only next to the real ones, and leaves the numbers it was given alone', () => {
    const data: PageData = { sum }
    expect(withMissing(data, [fuel])).toEqual({ sum, fuel: { kind: 'missing', label: 'צריכת דלק' } })
    expect(data).toEqual({ sum })
  })
  it('never hides a real query', () => {
    expect(withMissing({ sum }, [{ id: 'sum', label: 'מזויף', query: {} }, fuel])).toMatchObject({ sum, fuel: { kind: 'missing' } })
  })
  it('changes nothing when nothing is missing', () => {
    expect(withMissing({ sum }, undefined)).toEqual({ sum })
  })
  it('takes any saved id for a name only', () => {
    const data = withMissing({ sum }, [{ id: '__proto__', label: 'x', query: {} }, fuel])
    expect(data.sum).toEqual(sum)
    expect(data.fuel).toEqual({ kind: 'missing', label: 'צריכת דלק' })
    expect(data.kind).toBeUndefined()
  })
})
