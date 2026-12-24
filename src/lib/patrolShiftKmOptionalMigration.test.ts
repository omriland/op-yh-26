import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// What the function does is checked on a real Postgres in
// supabase/tests/patrol_shift_km_optional.sql. This file guards how it goes live.
const PATH = 'supabase/migrations/20261224150000_patrol_shift_km_optional.sql'
const repoFile = (path: string) => readFileSync(resolve(import.meta.dirname, '../..', path), 'utf8')
const migration = repoFile(PATH)
const workflow = repoFile('.github/workflows/deploy-edge-functions.yml')

describe('the ניידת kilometres migration', () => {
  it('recomputes the status when the vehicle changes, not only the readings', () => {
    expect(migration).toMatch(
      /after insert or update of odometer_start, odometer_end, vehicle_type on public\.shifts/,
    )
  })

  it('starts a deploy when it changes, and that deploy applies it once', () => {
    expect(workflow).toContain(`"${PATH}"`)
    expect(workflow.split(`-f ${PATH}`)).toHaveLength(2)
  })
})
