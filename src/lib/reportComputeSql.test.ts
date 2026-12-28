import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { COLUMNS, DIMENSIONS, FILTERS, MEASURES } from '../../supabase/functions/_shared/reportCatalog'

const root = resolve(import.meta.dirname, '../..')
const MIGRATION = 'supabase/migrations/20261229090000_report_builder.sql'
const sql = readFileSync(resolve(root, MIGRATION), 'utf8')
const workflow = readFileSync(resolve(root, '.github/workflows/deploy-edge-functions.yml'), 'utf8')

function functionText(name: string): string {
  const start = sql.indexOf(`create or replace function public.${name}(`)
  expect(start, name).toBeGreaterThan(-1)
  return sql.slice(start, sql.indexOf('$$;', start))
}
const createdFunctions = [...sql.matchAll(/create or replace function public\.(\w+)\(/g)].map((match) => match[1])

describe('faster reading of reports', () => {
  const FASTER = 'supabase/migrations/20261229100000_faster_report_reading.sql'
  const faster = readFileSync(resolve(root, FASTER), 'utf8')
  const textOf = (name: string) => faster.slice(faster.indexOf(`create or replace function public.${name}(`)).split('$$;')[0]

  it('checks the caller, the launch and the demo account before reading vehicles with more rights', () => {
    for (const name of ['report_treated_vehicles', 'report_treated_plates']) {
      const text = textOf(name)
      expect(text).toContain('security definer')
      expect(text).toContain('(select public.can_build_reports())')
      expect(text).toContain('not (select public.is_prelaunch_blocked_caller())')
      expect(text).toContain('e.is_demo = (select public.is_app_review_demo_caller())')
    }
    expect(textOf('report_event_facts')).toContain('security invoker')
  })
  it('withholds its functions from people who are not signed in', () => {
    for (const name of ['report_treated_vehicles(date, date)', 'report_treated_plates(date, date)', 'report_event_facts(date, date, boolean, boolean)']) {
      expect(faster).toMatch(new RegExp(`revoke all on function [^;]*public\\.${name.replace(/[()]/g, '\\$&')}[^;]*from public, anon;`))
    }
  })
  it('goes live right after the file it changes, on every deploy', () => {
    expect(workflow).toContain(`- "${FASTER}"`)
    const step = workflow.indexOf(`-f ${FASTER}`)
    expect(step).toBeGreaterThan(workflow.indexOf(`-f ${MIGRATION}`))
    expect(step).toBeLessThan(workflow.indexOf('- name: Apply shift manager shift powers'))
  })
})

// The numbers and the permissions are tested on a real database
// (scripts/report-builder/test/report-builder.sql). These guard what keeps them true.
describe('report builder migration', () => {
  it('computes and lists as the caller, after checking the caller is a manager', () => {
    for (const name of ['report_compute', 'report_records']) {
      const text = functionText(name)
      expect(text).toContain('security invoker')
      expect(text.indexOf('perform public.require_report_builder()')).toBeGreaterThan(-1)
      expect(text.indexOf('perform public.require_report_builder()')).toBeLessThan(text.indexOf('report_facts('))
    }
  })
  it('lets only the roles and the sharing checks run with more rights than the caller', () => {
    const definers = createdFunctions.filter((name) => functionText(name).includes('security definer'))
    expect(definers.sort()).toEqual(['is_saved_report_abandoned', 'is_saved_report_shared_with_me', 'owns_saved_report', 'report_people_roles'])
  })
  it('withholds every function from people who are not signed in', () => {
    const grants = sql.slice(sql.indexOf('foreach v_function in array'))
    for (const name of createdFunctions) expect(grants, name).toContain(`'${name}(`)
    expect(grants).toContain("'revoke all on function public.%s from public, anon'")
  })
  it('never builds a query from text', () => {
    const functions = sql.slice(0, sql.indexOf('-- Grants'))
    expect(functions).not.toMatch(/\bexecute\s+(format|')/)
  })
  it('knows every measure, division, condition and column the app offers', () => {
    const source = functionText('report_measure_source')
    for (const measure of Object.keys(MEASURES)) expect(source, measure).toContain(`'${measure}'`)
    const fits = functionText('report_dimension_fits')
    for (const dimension of Object.keys(DIMENSIONS)) expect(fits, dimension).toContain(`'${dimension}'`)
    const conditions = functionText('report_conditions')
    for (const field of Object.keys(FILTERS)) expect(conditions, field).toContain(`'${field}'`)
    const records = functionText('report_records')
    for (const column of new Set(Object.values(COLUMNS).flatMap((columns) => Object.keys(columns)))) {
      expect(records, column).toContain(`'${column}',`)
    }
  })
  it('goes live with the deploy, after the search files and before the shift powers', () => {
    expect(workflow).toContain(`- "${MIGRATION}"`)
    const step = workflow.indexOf(`-f ${MIGRATION}`)
    expect(step).toBeGreaterThan(workflow.indexOf('-f supabase/migrations/20261225160000_search_conditions.sql'))
    expect(step).toBeLessThan(workflow.indexOf('- name: Apply shift manager shift powers'))
  })
})
