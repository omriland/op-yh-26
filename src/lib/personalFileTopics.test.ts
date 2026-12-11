import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const repoRoot = resolve(import.meta.dirname, '../..')
const TOPICS_FILE = '20261211120000_personal_file_note_topics.sql'
const PERSONAL_FILES_FILE = '20261207150000_personal_files.sql'

const EXPECTED_TOPICS: Array<[string, string, number]> = [
  ['appearance', 'הופעה', 10],
  ['driving', 'נהיגה', 20],
  ['safety', 'בטיחות', 30],
  ['professionalism', 'מקצועיות', 40],
  ['controlled_traffic', 'תנועה נשלטת', 50],
  ['late_to_shifts', 'איחורים למשמרות', 60],
  ['missed_trainings', 'העדרות מהדרכות', 70],
  ['other', 'אחרים', 80],
]

const RETIRED_KEYS = ['discipline', 'harm_to_others', 'commendation']

function readTopicRows(source: string): Array<[string, string, number]> {
  const rowPattern = /\(\s*'([a-z_]+)'\s*,\s*'([^']+)'\s*,\s*(\d+)\s*,\s*true\s*\)/g
  return [...source.matchAll(rowPattern)].map(
    (match) => [match[1], match[2], Number(match[3])] as [string, string, number],
  )
}

describe('personal file note topics migration', () => {
  const sql = readFileSync(resolve(repoRoot, 'supabase/migrations', TOPICS_FILE), 'utf8')

  it('lists the eight checkboxes in order, then leaves room for free text on the note', () => {
    expect(readTopicRows(sql)).toEqual(EXPECTED_TOPICS)
  })

  it('updates an existing label instead of inserting a second copy', () => {
    expect(sql).toContain('on conflict (key) do update')
    expect(sql).toContain('name_he = excluded.name_he')
    expect(sql).toContain('sort_order = excluded.sort_order')
    expect(sql).toContain('active = true')
  })

  it('retires the previous labels and does not delete them', () => {
    for (const key of RETIRED_KEYS) expect(sql).toContain(`'${key}'`)
    expect(sql).toContain('active = false')
    expect(sql).not.toMatch(/delete\s+from\s+public\.personal_file_labels/i)
  })
})

describe('deploy workflow for personal file note topics', () => {
  const workflow = readFileSync(
    resolve(repoRoot, '.github/workflows/deploy-edge-functions.yml'),
    'utf8',
  )

  it('starts the deploy when the topics migration is merged', () => {
    const pathsStart = workflow.indexOf('paths:')
    const pathsEnd = workflow.indexOf('workflow_dispatch:')
    expect(pathsStart).toBeGreaterThan(-1)
    expect(pathsEnd).toBeGreaterThan(pathsStart)
    const pathsBlock = workflow.slice(pathsStart, pathsEnd)
    expect(pathsBlock).toContain(`"supabase/migrations/${TOPICS_FILE}"`)
  })

  it('applies the topics file after the personal files file that creates the labels', () => {
    const personalRun = workflow.indexOf(`-f supabase/migrations/${PERSONAL_FILES_FILE}`)
    const topicsRun = workflow.indexOf(`-f supabase/migrations/${TOPICS_FILE}`)
    const nextStep = workflow.indexOf('name: Apply lead shift delete migration')
    expect(personalRun).toBeGreaterThan(-1)
    expect(topicsRun).toBeGreaterThan(personalRun)
    expect(nextStep).toBeGreaterThan(topicsRun)
  })
})
