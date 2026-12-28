import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const workflow = readFileSync(resolve(import.meta.dirname, '../../.github/workflows/deploy-edge-functions.yml'), 'utf8')

describe('deploy of the reports chat', () => {
  it('deploys report-compose with the other functions', () => {
    const deployed = workflow.match(/for fn in (.*?); do/)?.[1].split(' ')
    expect(deployed).toContain('report-compose')
  })
})
