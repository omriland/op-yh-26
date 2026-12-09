import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const repoRoot = resolve(import.meta.dirname, '../..')
const workflow = readFileSync(
  resolve(repoRoot, '.github/workflows/deploy-edge-functions.yml'),
  'utf8',
)

const DISTRICT_FILE = '20261209140000_events_district_from_shift_vehicle.sql'
const ORDER_FILE = '20261209140100_vehicle_kinds_heavy_truck_order.sql'
const STEP_NAME = 'name: Apply shift district and car order'

describe('deploy workflow for shift district and car order', () => {
  it('starts the deploy when either migration file is merged', () => {
    const pathsStart = workflow.indexOf('paths:')
    const pathsEnd = workflow.indexOf('workflow_dispatch:')
    expect(pathsStart).toBeGreaterThan(-1)
    expect(pathsEnd).toBeGreaterThan(pathsStart)
    const pathsBlock = workflow.slice(pathsStart, pathsEnd)
    expect(pathsBlock).toContain(`"supabase/migrations/${DISTRICT_FILE}"`)
    expect(pathsBlock).toContain(`"supabase/migrations/${ORDER_FILE}"`)
  })

  it('applies both files after every replay and before the functions deploy', () => {
    const lastDeleteMention = workflow.lastIndexOf(
      '20261202150000_delete_empty_shift_event_on_shift.sql',
    )
    const lastLiveShiftsMention = workflow.lastIndexOf('live_shifts_with_shift_born_lead.sql')
    const deployFunctions = workflow.indexOf('name: Deploy functions')
    expect(deployFunctions).toBeGreaterThan(-1)

    const districtRun = workflow.indexOf(`-f supabase/migrations/${DISTRICT_FILE}`)
    const orderRun = workflow.indexOf(`-f supabase/migrations/${ORDER_FILE}`)
    expect(districtRun).toBeGreaterThan(-1)
    expect(orderRun).toBeGreaterThan(districtRun)

    for (const position of [districtRun, orderRun]) {
      expect(position).toBeGreaterThan(lastDeleteMention)
      expect(position).toBeGreaterThan(lastLiveShiftsMention)
      expect(position).toBeLessThan(deployFunctions)
    }
  })

  it('keeps running the step when an earlier step failed, as long as credentials exist', () => {
    const stepStart = workflow.indexOf(STEP_NAME)
    const deployFunctions = workflow.indexOf('name: Deploy functions')
    expect(stepStart).toBeGreaterThan(-1)
    const stepBlock = workflow.slice(stepStart, deployFunctions)
    expect(stepBlock).toContain(
      "if: ${{ !cancelled() && steps.creds.outputs.present == 'true' }}",
    )
    expect(stepBlock).toContain(DISTRICT_FILE)
    expect(stepBlock).toContain(ORDER_FILE)
  })
})
