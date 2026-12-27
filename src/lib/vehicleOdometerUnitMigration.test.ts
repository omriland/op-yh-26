import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// What the triggers do is checked on a real Postgres in
// supabase/tests/vehicle_odometer_unit.sql. This file guards how they go live.
const MIGRATIONS = 'supabase/migrations'
const PATH = `${MIGRATIONS}/20261228090000_vehicle_odometer_unit.sql`
const RAW_GAP_RULE = '20261206120000_km_gap_auto_approve_small.sql'
const repoPath = (path: string) => resolve(import.meta.dirname, '../..', path)
const repoFile = (path: string) => readFileSync(repoPath(path), 'utf8')
const migration = repoFile(PATH)
const workflow = repoFile('.github/workflows/deploy-edge-functions.yml')

function triggersCreatedOn(table: string): string[] {
  const createsTrigger = new RegExp(`create trigger (\\w+)\\s+before [^;]*?on public\\.${table}\\b`, 'g')
  return [...migration.matchAll(createsTrigger)].map((match) => match[1]!)
}

describe('the vehicle odometer unit migration', () => {
  it('starts a deploy when it changes, and that deploy applies it once', () => {
    expect(workflow).toContain(`"${PATH}"`)
    expect(workflow.split(`-f ${PATH}`)).toHaveLength(2)
  })

  it('lands before the edge functions that read the new column', () => {
    expect(workflow.indexOf(`-f ${PATH}`)).toBeLessThan(workflow.indexOf('- name: Deploy functions'))
  })

  it('takes the rule that reads miles as km off every deploy', () => {
    expect(workflow).not.toContain(`${MIGRATIONS}/${RAW_GAP_RULE}`)
  })

  it('is the last migration that defines the small gap rule', () => {
    const definingFiles = readdirSync(repoPath(MIGRATIONS))
      .filter((name) => repoFile(`${MIGRATIONS}/${name}`).includes('function public.auto_approve_small_km_gap()'))
      .sort()
    expect(definingFiles.at(-1)).toBe(PATH.split('/').at(-1))
  })

  it('knows the unit before the gap is measured, because triggers fire in name order', () => {
    const names = triggersCreatedOn('event_responders')
    expect(names).toContain('event_responders_fill_odometer_unit')
    expect(names).toContain('event_responders_km_gap_auto_approve')
    expect([...names].sort()[0]).toBe('event_responders_fill_odometer_unit')
    expect('event_responders_default_vehicle_plate' < 'event_responders_fill_odometer_unit').toBe(true)
  })

  it('converts a shift total before the private-car guard compares it', () => {
    const [name] = triggersCreatedOn('shifts')
    expect(name! < 'shifts_personal_car_odometer_admin').toBe(true)
  })

  it('changes no saved number', () => {
    expect(migration).not.toMatch(/^\s*update public\./m)
  })
})
