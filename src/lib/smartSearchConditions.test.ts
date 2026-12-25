import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  CONDITION_FIELDS,
  CONDITION_OPS,
  MAX_CONDITIONS,
  MISSING_VALUES,
  validateConditions,
} from '../../supabase/functions/_shared/smartSearchConditions'
import { validateSmartSearchFilter } from '../../supabase/functions/_shared/smartSearchFilter'

const vocab = { eventTypes: ['תאונה'], districts: ['צפון'], vehicleKinds: ['אוטובוס', 'אופנוע'], hitTypes: [] }
const keep = (field: string, op: string, ...values: unknown[]) => validateConditions([{ field, op, values }], vocab)

describe('validateConditions', () => {
  it.each([
    ['mine', 'is', 'responder'],
    ['lead', 'is_not', 'מוטי'],
    ['origin', 'is', 'shift'],
    ['vehicle_kind', 'is', 'אוטובוס'],
    ['vehicle_count', 'at_least', '3'],
    ['missing', 'is_not', 'photos'],
    ['weekday', 'is', '6'],
  ])('keeps %s %s %s as it is', (field, op, value) => {
    expect(keep(field, op, value)).toEqual([{ field, op, values: [value] }])
  })
  it.each([
    ['an unknown field', 'password', 'is', 'x'],
    ['an unknown op', 'mine', 'like', 'responder'],
    ['a vehicle kind outside the list', 'vehicle_kind', 'is', 'צוללת'],
    ['a count op on a name', 'lead', 'at_least', 'מוטי'],
    ['a number that is not one', 'km', 'at_least', 'הרבה'],
    ['a number turned around', 'km', 'is_not', '5'],
    ['one hour alone', 'hours', 'is', '22:00'],
    ['no values', 'lead', 'is', ''],
  ])('drops %s', (_why, field, op, value) => {
    expect(keep(field, op, value)).toEqual([])
  })
  it('keeps the known values of a list and drops the rest', () => {
    expect(keep('vehicle_kind', 'is', 'אוטובוס', 'צוללת', 7, 'אוטובוס')).toEqual([{ field: 'vehicle_kind', op: 'is', values: ['אוטובוס'] }])
  })
  it('reads "is 2" as exactly 2', () => {
    expect(keep('vehicle_count', 'is', '2')).toEqual([{ field: 'vehicle_count', op: 'exactly', values: ['2'] }])
  })
  it('accepts a night that runs over midnight and refuses an hour that does not exist', () => {
    expect(keep('hours', 'is', '22:00', '06:00')).toHaveLength(1)
    expect(keep('hours', 'is', '25:00', '06:00')).toEqual([])
  })
  it('drops a repeated condition and caps the list', () => {
    const one = { field: 'lead', op: 'is', values: ['מוטי'] }
    expect(validateConditions([one, one], vocab)).toHaveLength(1)
    const many = Array.from({ length: 30 }, (_, i) => ({ field: 'lead', op: 'is', values: [`שם ${i}`] }))
    expect(validateConditions(many, vocab)).toHaveLength(MAX_CONDITIONS)
  })
  it.each([null, 'x', {}, [null, 3, 'x']])('survives %j', (raw) => {
    expect(validateConditions(raw, vocab)).toEqual([])
  })
})

describe('conditions in a filter', () => {
  const conditions = [{ field: 'origin', op: 'is', values: ['shift'] }]
  it('are absent when there are none', () => {
    expect(validateSmartSearchFilter({ conditions: [] }, vocab)).not.toHaveProperty('conditions')
  })
  it('open a search for people alone to events', () => {
    expect(validateSmartSearchFilter({ entity: 'people', conditions }, vocab)).toMatchObject({ entity: 'both', conditions })
  })
})

// The behaviour is tested on a real database (scripts/smart-search/test/conditions.sql);
// these keep the two lists of fields the same and the function safe.
describe('search conditions migration', () => {
  const sql = readFileSync(
    resolve(import.meta.dirname, '../../supabase/migrations/20261225160000_search_conditions.sql'), 'utf8')
  const quoted = (text: string) => [...text.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort()

  it('knows exactly the fields and ops the app knows', () => {
    expect(quoted(/'field' in \(([^)]*)\)/.exec(sql)![1])).toEqual([...CONDITION_FIELDS].sort())
    expect(quoted(/'op' in \(([^)]*)\)/.exec(sql)![1])).toEqual([...CONDITION_OPS].sort())
    for (const field of CONDITION_FIELDS) expect(sql, field).toContain(`when '${field}' then`)
    for (const value of MISSING_VALUES) expect(sql, value).toContain(`'${value}' = any (v_values)`)
  })
  it('runs as the caller, so RLS scopes every row', () => {
    expect(sql).not.toContain('security definer')
    expect(sql.match(/security invoker/g)!.length).toBeGreaterThanOrEqual(2)
  })
  it('goes live through the deploy workflow, before the function that returns conditions', () => {
    const workflow = readFileSync(resolve(import.meta.dirname, '../../.github/workflows/deploy-edge-functions.yml'), 'utf8')
    const applied = workflow.indexOf('-f supabase/migrations/20261225160000_search_conditions.sql')
    expect(applied).toBeGreaterThan(workflow.indexOf('-f supabase/migrations/20261101121000_admin_search_archive.sql'))
    expect(applied).toBeLessThan(workflow.indexOf('name: Deploy functions'))
  })
})
