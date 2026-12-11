import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PERSONAL_CAR_ODOMETER_ADMIN_ONLY } from './shiftOdometerAccess'

const srcDir = resolve(import.meta.dirname)
const MIGRATION_NAME = '20261209130100_personal_car_odometer_admin_only.sql'
const migration = readFileSync(resolve(srcDir, '../../supabase/migrations', MIGRATION_NAME), 'utf8')

function guardBody(): string {
  const start = migration.indexOf('function public.enforce_personal_car_odometer_admin(')
  expect(start, 'guard function is missing').toBeGreaterThanOrEqual(0)
  const next = migration.indexOf('create or replace function', start + 1)
  return migration.slice(start, next === -1 ? undefined : next)
}

describe('the guard function', () => {
  it('is security definer with a fixed search path', () => {
    const body = guardBody()
    expect(body).toMatch(/security definer/i)
    expect(body).toMatch(/set search_path = public/i)
  })

  it('lets admin and super_admin through and never checks shift_lead', () => {
    const body = guardBody()
    expect(body).toContain("has_role(auth.uid(), 'admin')")
    expect(body).toContain("has_role(auth.uid(), 'super_admin')")
    expect(body).not.toContain('shift_lead')
  })

  it('looks at the old and the new vehicle type', () => {
    const body = guardBody()
    expect(body).toContain("old.vehicle_type = 'personal'")
    expect(body).toContain("new.vehicle_type = 'personal'")
  })

  it('compares all three readings with is distinct from', () => {
    const body = guardBody()
    for (const column of ['odometer_start', 'odometer_end', 'total_km']) {
      expect(body).toMatch(new RegExp(`new\\.${column} is distinct from old\\.${column}`))
    }
  })

  it('keeps the account deletion bypass', () => {
    expect(guardBody()).toContain('yahpaz.deleting_account')
  })

  it('raises exactly the sentence the web matches, in the version the deploy ends on', () => {
    const latest = readFileSync(
      resolve(srcDir, '../../supabase/migrations/20261211090100_shift_manager_shift_powers.sql'),
      'utf8',
    )
    const start = latest.indexOf('function public.enforce_personal_car_odometer_admin(')
    const end = latest.indexOf('$$;', start)
    expect(latest.slice(start, end)).toContain(`raise exception '${PERSONAL_CAR_ODOMETER_ADMIN_ONLY}'`)
  })
})

describe('the trigger', () => {
  it('runs before insert or update on every shifts row', () => {
    expect(migration).toMatch(/drop trigger if exists shifts_personal_car_odometer_admin/i)
    expect(migration).toMatch(
      /create trigger shifts_personal_car_odometer_admin\s+before insert or update on public\.shifts\s+for each row/i,
    )
  })
})

describe('what the migration leaves alone', () => {
  it('does not redefine the identity trigger function', () => {
    expect(migration).not.toContain('enforce_shift_identity_edit')
  })

  it('does not change saved kilometres', () => {
    expect(migration).not.toMatch(/update\s+public\.shifts/i)
  })
})
