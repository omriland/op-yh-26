import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const repoRoot = resolve(import.meta.dirname, '../..')
const CRON_FILE = '20261216090200_volunteer_sync_cron.sql'
const POWERS_FILE = '20261211090100_shift_manager_shift_powers.sql'

function readRepoFile(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), 'utf8')
}

const cronMigration = readRepoFile(`supabase/migrations/${CRON_FILE}`).toLowerCase()
const workflow = readRepoFile('.github/workflows/deploy-edge-functions.yml')

describe('volunteer sync cron migration', () => {
  it('defines invoke_volunteer_sync with the Vault key pattern and a 50 s timeout', () => {
    expect(cronMigration).toContain('function public.invoke_volunteer_sync()')
    expect(cronMigration).toContain('yahpaz_service_role_key')
    expect(cronMigration).toContain('/functions/v1/volunteer-sync')
    expect(cronMigration).toMatch(/timeout_milliseconds\s*:=\s*50000/)
    expect(cronMigration).toContain('{"action":"run"}')
  })

  it('schedules volunteer-sync every 5 minutes', () => {
    expect(cronMigration).toMatch(/cron\.schedule\(\s*'volunteer-sync',\s*'\*\/5 \* \* \* \*'/)
  })

  it('unschedules before it schedules, so it can run again', () => {
    const unschedule = cronMigration.indexOf("cron.unschedule('volunteer-sync')")
    const schedule = cronMigration.indexOf('cron.schedule(')
    expect(unschedule).toBeGreaterThanOrEqual(0)
    expect(schedule).toBeGreaterThan(unschedule)
  })

  it('revokes execute from public, anon and authenticated', () => {
    expect(cronMigration).toMatch(
      /revoke all on function public\.invoke_volunteer_sync\(\) from public, anon, authenticated/,
    )
  })

  it('contains no key, address or phone number', () => {
    expect(cronMigration).not.toMatch(/eyj[a-z0-9_-]{10,}/)
    expect(cronMigration).not.toMatch(/@[a-z0-9-]+\.[a-z]{2,}/)
  })
})

describe('deploy workflow for volunteer sync', () => {
  it('deploys volunteer-sync with --no-verify-jwt', () => {
    const loopLine = workflow
      .split('\n')
      .find((line) => line.includes('for fn in') && line.includes('partner-auth'))
    expect(loopLine, 'the --no-verify-jwt loop is missing').toBeDefined()
    expect(loopLine).toMatch(/\bvolunteer-sync\b/)
  })

  it('does not deploy volunteer-sync in the normal loop', () => {
    const normalLoop = workflow.split('\n').find((line) => line.includes('for fn in') && line.includes('admin-users'))
    expect(normalLoop).toBeDefined()
    expect(normalLoop).not.toMatch(/\bvolunteer-sync\b/)
  })

  it('lists the cron migration in the path filter and applies it before the final powers step', () => {
    const occurrences = workflow.split(CRON_FILE).length - 1
    expect(occurrences).toBeGreaterThanOrEqual(2)
    const applyStep = workflow.indexOf(`-f supabase/migrations/${CRON_FILE}`)
    const finalStep = workflow.indexOf(`-f supabase/migrations/${POWERS_FILE}`)
    expect(applyStep).toBeGreaterThanOrEqual(0)
    expect(finalStep).toBeGreaterThan(applyStep)
  })

  it('applies the cron migration after the sync migration that creates the tables', () => {
    const syncStep = workflow.indexOf('-f supabase/migrations/20261216090100_volunteer_system_sync.sql')
    const cronStep = workflow.indexOf(`-f supabase/migrations/${CRON_FILE}`)
    expect(syncStep).toBeGreaterThanOrEqual(0)
    expect(cronStep).toBeGreaterThan(syncStep)
  })
})
