import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '../..')
const MIGRATION = 'supabase/migrations/20270101120000_hide_logged_shift_from_bar.sql'
const LIVE_SHIFTS = 'supabase/migrations/20261122120000_shift_live_events.sql'
const migration = readFileSync(resolve(root, MIGRATION), 'utf8')
const workflow = readFileSync(
  resolve(root, '.github/workflows/deploy-edge-functions.yml'),
  'utf8',
)

describe('my_current_shift', () => {
  it('leaves out a fully logged shift only after its end', () => {
    expect(migration).toContain(
      'and (now() < s.ends_at or not public.shift_logging_complete(s.id))',
    )
  })

  it('stays closed to people who are not signed in, and the helper to everyone', () => {
    expect(migration).toContain(
      'revoke all on function public.my_current_shift() from public, anon;',
    )
    expect(migration).toContain(
      'revoke all on function public.shift_logging_complete(uuid) from public, anon, authenticated;',
    )
  })
})

describe('the deploy workflow', () => {
  it('applies the file when it changes, after the last replay of the older body', () => {
    expect(workflow).toContain(`- "${MIGRATION}"`)
    const apply = workflow.indexOf(`-f ${MIGRATION}`)
    expect(apply).toBeGreaterThan(workflow.lastIndexOf(LIVE_SHIFTS))
  })
})
