import { describe, expect, it } from 'vitest'
import { comparisonRange, resolvePeriod, resolveQueries, validateReportData } from '../../supabase/functions/_shared/reportQueries'
import type { ReportVocab } from '../../supabase/functions/_shared/reportQueries'

const vocab: ReportVocab = {
  eventTypes: ['תאונה', 'תקוע'],
  districts: ['צפון', 'דרום'],
  vehicleKinds: ['פרטי', 'אופנוע'],
}
const TODAY = '2026-12-28'
const check = (raw: unknown) => validateReportData(raw, vocab)
const withQuery = (query: Record<string, unknown>, more: Record<string, unknown> = {}) =>
  check({ kind: 'flexible', title: 'דוח', period: 'this_month', queries: [query], ...more })

describe('validateReportData', () => {
  it('keeps a valid mix of events, shifts and media in one query', () => {
    const { data, problems } = withQuery({ id: 'byLead', label: 'לפי אחמ״ש', measures: ['events', 'shifts', 'media'], by: 'lead' })
    expect(problems).toEqual([])
    expect(data.queries).toEqual([
      { id: 'byLead', label: 'לפי אחמ״ש', filters: [], measures: ['events', 'shifts', 'media'], by: 'lead' },
    ])
  })
  it('names an unknown measure and keeps the known one', () => {
    const { data, problems } = withQuery({ id: 'q', measures: ['fuel_cost', 'events'] })
    expect(data.queries[0]).toMatchObject({ measures: ['events'] })
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('fuel_cost')
  })
  it('drops a query with an unknown dimension and names it', () => {
    const { data, problems } = withQuery({ id: 'q', measures: ['events'], by: 'weather' })
    expect(data.queries).toEqual([])
    expect(problems.join()).toContain('weather')
  })
  it('does not take names every object has as measures or dimensions', () => {
    expect(withQuery({ id: 'q', measures: ['constructor'] }).data.queries).toEqual([])
    expect(withQuery({ id: 'q', measures: ['events'], by: 'toString' }).data.queries).toEqual([])
  })
  it('refuses a measure that its dimension does not fit', () => {
    const { data, problems } = withQuery({ id: 'q', measures: ['events', 'shifts'], by: 'district' })
    expect(data.queries[0]).toMatchObject({ measures: ['events'], by: 'district' })
    expect(problems.join()).toMatch(/shifts.*district/)
  })
  it('splits one measure only, and never a person dimension by the other', () => {
    expect(withQuery({ id: 'q', measures: ['events', 'open'], by: 'lead', split: 'type' }).data.queries[0]).toMatchObject({
      measures: ['events'], split: 'type',
    })
    const both = withQuery({ id: 'q', measures: ['events'], by: 'responder', split: 'role' })
    expect(both.data.queries[0]).not.toHaveProperty('split')
    expect(both.problems.join()).toContain('role')
  })
  it('computes nothing under a report filter it cannot keep whole, and says which values it does not know', () => {
    const { data, problems } = withQuery(
      { id: 'q', measures: ['events'] },
      { filters: [{ field: 'district', op: 'is', values: ['אילת'] }, { field: 'type', op: 'is_not', values: ['תאונה', 'שריפה'] }] },
    )
    expect(data.queries).toEqual([])
    expect(problems.join()).toContain('אילת')
    expect(problems.join()).toContain('שריפה')
  })
  it('drops only the query whose own filter it cannot keep, instead of showing a wider number', () => {
    for (const filters of [[{ field: 'district', op: 'is', values: ['צפון', 'אילת'] }], [{ field: 'weather', op: 'is', values: ['גשם'] }], { field: 'district' }]) {
      const { data, problems } = check({ queries: [{ id: 'narrow', measures: ['events'], filters }, { id: 'all', measures: ['events'] }] })
      expect(data.queries.map((query) => query.id)).toEqual(['all'])
      expect(problems).toHaveLength(1)
    }
  })
  it('keeps free names for people, and only real clock times for hours', () => {
    const ask = (values: string[]) => withQuery({ id: 'q', measures: ['events'] },
      { filters: [{ field: 'person', op: 'is', values: ['רונית'] }, { field: 'hours', op: 'is', values }] }).data
    expect(ask(['22:00', '06:00']).filters).toHaveLength(2)
    expect(ask(['22:00', '25:00']).queries).toEqual([])
  })
  it('names unknown list columns and keeps the rest', () => {
    const { data, problems } = withQuery({ id: 'q', rows: 'events', columns: ['date', 'phone', 'type'] })
    expect(data.queries[0]).toMatchObject({ rows: 'events', columns: ['date', 'type'] })
    expect(problems.join()).toContain('phone')
  })
  it('refuses a repeated or badly formed query id', () => {
    const { data, problems } = check({
      period: 'today',
      queries: [{ id: 'a', measures: ['events'] }, { id: 'a', measures: ['media'] }, { id: 'a.b', measures: ['events'] }],
    })
    expect(data.queries.map((q) => q.id)).toEqual(['a'])
    expect(problems).toHaveLength(2)
  })
  it('turns around dates given in the wrong order and refuses dates that do not exist', () => {
    expect(check({ from: '2026-12-10', to: '2026-12-01', queries: [] }).data).toMatchObject({ from: '2026-12-01', to: '2026-12-10' })
    const wrong = check({ from: '2026-02-30', to: '2026-12-01', queries: [] })
    expect(wrong.problems.join()).toContain('2026-02-30')
  })
  it('drops a query whose own dates do not exist, instead of showing the dates of the report under its name', () => {
    for (const dates of [{ period: 'last_year' }, { from: '2026-11-31', to: '2026-12-05' }]) {
      const { data, problems } = check({ queries: [{ id: 'past', measures: ['events'], ...dates }, { id: 'now', measures: ['events'] }] })
      expect(data.queries.map((query) => query.id)).toEqual(['now'])
      expect(problems).toHaveLength(1)
    }
    expect(check({ period: 'last_year', queries: [{ id: 'q', measures: ['events'] }] }).data.queries).toEqual([])
  })
  it('refuses a filter with more values than the system keeps, instead of cutting it', () => {
    const values = Array.from({ length: 21 }, (_, index) => `כביש ${index}`)
    const ask = (count: number) => withQuery({ id: 'q', measures: ['events'], filters: [{ field: 'road', op: 'is_not', values: values.slice(0, count) }] })
    expect(ask(20).data.queries[0].filters[0].values).toHaveLength(20)
    expect(ask(21).data.queries).toEqual([])
    expect(ask(21).problems).toHaveLength(1)
  })
  it('keeps the number of rows a list asks for', () => {
    expect(withQuery({ id: 'q', rows: 'events', columns: ['date'], limit: 10 }).data.queries[0].limit).toBe(10)
    expect(withQuery({ id: 'q', rows: 'events', columns: ['date'] }).data.queries[0]).not.toHaveProperty('limit')
  })
  it('gives an empty, usable report for anything that is not a report', () => {
    for (const raw of [null, 'x', [], 5, { queries: 'all' }]) {
      expect(check(raw).data).toMatchObject({ kind: 'flexible', period: 'this_month', filters: [], queries: [] })
    }
  })
})

describe('resolvePeriod', () => {
  it.each([
    ['today', '2027-01-01', '2027-01-01', '2027-01-01'],
    ['yesterday', '2027-01-01', '2026-12-31', '2026-12-31'],
    ['this_month', '2027-01-01', '2027-01-01', '2027-01-01'],
    ['last_month', '2027-01-15', '2026-12-01', '2026-12-31'],
    ['last_month', '2028-03-31', '2028-02-01', '2028-02-29'],
    // 28.12.2026 is a Monday; a week runs from Sunday to Saturday.
    ['this_week', '2026-12-28', '2026-12-27', '2026-12-28'],
    ['last_week', '2026-12-28', '2026-12-20', '2026-12-26'],
    ['last_7_days', '2027-01-03', '2026-12-28', '2027-01-03'],
    ['last_30_days', '2026-12-28', '2026-11-29', '2026-12-28'],
    ['this_year', '2026-12-28', '2026-01-01', '2026-12-28'],
  ] as const)('%s on %s', (period, today, from, to) => {
    expect(resolvePeriod(period, today)).toEqual({ from, to })
  })
})

describe('comparisonRange', () => {
  it('compares a month to date with the same days a month earlier', () => {
    expect(comparisonRange({ from: '2026-12-01', to: '2026-12-28' })).toEqual({ from: '2026-11-01', to: '2026-11-28' })
  })
  it('stops at the end of a shorter month', () => {
    expect(comparisonRange({ from: '2027-03-01', to: '2027-03-30' })).toEqual({ from: '2027-02-01', to: '2027-02-28' })
  })
  it('compares a full month with the full month before it', () => {
    expect(comparisonRange({ from: '2027-02-01', to: '2027-02-28' })).toEqual({ from: '2027-01-01', to: '2027-01-31' })
  })
  it('compares any other range with the same number of days just before it', () => {
    expect(comparisonRange({ from: '2026-12-10', to: '2026-12-16' })).toEqual({ from: '2026-12-03', to: '2026-12-09' })
  })
})

describe('resolveQueries', () => {
  it('does not take a week or a day that starts on the 1st for a month', () => {
    const previousOf = (period: string, today: string) =>
      resolveQueries(withQuery({ id: 'q', measures: ['events'] }, { period }).data, today)[0].previous
    expect(previousOf('last_7_days', '2027-01-07')).toEqual({ from: '2026-12-25', to: '2026-12-31' })
    expect(previousOf('today', '2027-01-01')).toEqual({ from: '2026-12-31', to: '2026-12-31' })
    expect(previousOf('this_month', '2027-01-07')).toEqual({ from: '2026-12-01', to: '2026-12-07' })
  })
  it('moves a saved relative period with the day it is opened', () => {
    const { data } = withQuery({ id: 'q', measures: ['events'] }, { period: 'last_month' })
    expect(resolveQueries(data, '2027-02-03')[0]).toMatchObject({ from: '2027-01-01', to: '2027-01-31' })
  })
  it('lets a query keep a period and filters of its own, on top of the report filters', () => {
    const { data } = withQuery(
      { id: 'q', measures: ['events'], from: '2026-11-01', to: '2026-11-30', filters: [{ field: 'district', op: 'is', values: ['דרום'] }] },
      { filters: [{ field: 'weekday', op: 'is', values: ['5', '6'] }] },
    )
    expect(resolveQueries(data, TODAY)[0]).toMatchObject({
      from: '2026-11-01',
      to: '2026-11-30',
      filters: [
        { field: 'weekday', op: 'is', values: ['5', '6'] },
        { field: 'district', op: 'is', values: ['דרום'] },
      ],
    })
  })
  it('asks for a comparison only for totals, and only inside the time that has data', () => {
    const { data } = check({
      period: 'this_month',
      queries: [{ id: 'sum', measures: ['events'] }, { id: 'days', measures: ['events'], by: 'day' }],
    })
    const [sum, days] = resolveQueries(data, TODAY)
    expect(sum.previous).toEqual({ from: '2026-11-01', to: '2026-11-28' })
    expect(days.previous).toBeUndefined()
    expect(resolveQueries({ ...data, period: undefined, from: '2026-11-01', to: '2026-11-30' }, TODAY)[0].previous).toBeUndefined()
  })
  it('never asks beyond today for a range that has started', () => {
    const { data } = check({ from: '2026-12-01', to: '2026-12-31', queries: [{ id: 'q', measures: ['events'] }] })
    expect(resolveQueries(data, TODAY)[0].to).toBe(TODAY)
  })
})
