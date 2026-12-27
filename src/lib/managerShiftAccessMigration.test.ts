import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const migrationsDir = resolve(import.meta.dirname, '../../supabase/migrations')
const NAME = '20261227120000_manager_shift_access.sql'
const read = (name: string) => readFileSync(resolve(migrationsDir, name), 'utf8')
const migration = read(NAME)
const workflow = readFileSync(
  resolve(import.meta.dirname, '../../.github/workflows/deploy-edge-functions.yml'),
  'utf8',
)

function functionBody(source: string, name: string): string {
  const start = source.indexOf(`create or replace function public.${name}(`)
  expect(start, `function ${name} is missing`).toBeGreaterThanOrEqual(0)
  return source.slice(start, source.indexOf('\n$$;', start) + 4)
}

function policy(name: string): string {
  const start = migration.indexOf(`create policy ${name} on `)
  expect(start, `policy ${name} is missing`).toBeGreaterThanOrEqual(0)
  return migration.slice(start, migration.indexOf(';', start))
}

describe('who counts as a manager', () => {
  it('is admin and super_admin, and no other role', () => {
    const roles = [...functionBody(migration, 'manages_every_shift').matchAll(/has_role\(auth\.uid\(\), '(\w+)'\)/g)]
    expect(roles.map((match) => match[1]).sort()).toEqual(['admin', 'super_admin'])
  })

  it('keeps photos to shift-born events on the caller\'s side of the demo wall', () => {
    const body = functionBody(migration, 'manager_may_write_shift_media')
    expect(body).toContain('public.manages_every_shift()\n    and exists')
    expect(body).toContain("e.origin = 'shift'")
    expect(body).toContain('e.is_demo is not distinct from public.is_app_review_demo_caller()')
  })

  it('keeps the opening time and the need for hours', () => {
    const body = functionBody(migration, 'manager_shift_event_window_open')
    expect(body).toContain('public.manages_every_shift()\n    and exists')
    expect(body).toContain('s.starts_at is not null')
    expect(body).toContain("now() >= s.starts_at - interval '30 minutes'")
  })
})

describe('the media policies', () => {
  const eventRows = ['event_media_insert', 'event_media_update', 'event_media_delete']
  const files = ['event_media_storage_insert', 'event_media_storage_delete']
  const plates = ['event_media_plates_insert', 'event_media_plates_delete']

  it.each([...eventRows, ...files])('%s keeps the crew rule whole and adds the manager beside it', (name) => {
    expect(policy(name)).toMatch(
      /\(public\.is_assigned_to_event\((.+)\) and public\.crew_may_write_event\(\1\)\)\s+or public\.manager_may_write_shift_media\(\1\)/,
    )
  })

  it.each([...eventRows, ...plates])('%s stays with the person who uploaded the photo', (name) => {
    expect(policy(name)).toContain('uploaded_by = auth.uid()\n')
  })

  it('checks an update both before and after the change', () => {
    expect(policy('event_media_update').split('uploaded_by = auth.uid()')).toHaveLength(3)
  })

  it('takes no new file for a cancelled event', () => {
    expect(policy('event_media_storage_insert')).toContain('e.is_cancelled is false')
  })

  it.each([...files, 'event_media_storage_select'])('%s stays inside the event-media bucket', (name) => {
    expect(policy(name)).toContain("bucket_id = 'event-media'")
  })
})

describe('the recreated functions', () => {
  const MANAGER_WINDOW = /\n +and not public\.manager_shift_event_window_open\([\w.]+\)/

  it.each([
    ['create_shift_event', '20261210120000_shift_event_window.sql'],
    ['cancel_shift_event', '20261210170000_cancel_shift_event.sql'],
  ])('%s differs from its latest body only by the manager window', (name, source) => {
    const body = functionBody(migration, name)
    expect(body).toMatch(MANAGER_WINDOW)
    expect(body.replace(MANAGER_WINDOW, '')).toBe(functionBody(read(source), name))
  })

  it('close_shift_reopen differs from its latest body only by who may call it', () => {
    const latest = functionBody(read('20261220120000_shift_reopen_for_crew.sql'), 'close_shift_reopen')
    expect(functionBody(migration, 'close_shift_reopen')).toBe(
      latest.replace(
        "auth.uid() is null or not public.has_role(auth.uid(), 'super_admin')",
        'not public.manages_every_shift()',
      ),
    )
  })

  it('reopen_shift_for_crew refuses an unfinished shift only while the crew still has its 30 days', () => {
    const body = functionBody(migration, 'reopen_shift_for_crew')
    expect(body).toContain('if not public.manages_every_shift() then')
    expect(body).toMatch(
      /is distinct from 'closed'\s+and not public\.shift_reopen_active\(p_shift_id\)\s+and not public\.shift_crew_days_passed\(p_shift_id\) then/,
    )
  })

  it('counts the 30 days as the crew rules do, with hours and without', () => {
    const body = functionBody(migration, 'shift_crew_days_passed')
    expect(body).toContain("now() >= s.ends_at + interval '30 days'")
    expect(body).toContain("(timezone('Asia/Jerusalem', now()))::date > s.shift_date + 30")
  })
})

describe('the deploy workflow', () => {
  const apply = workflow.indexOf(`cat supabase/migrations/${NAME}`)

  it('starts on a change of the file and applies it once', () => {
    expect(workflow).toContain(`- "supabase/migrations/${NAME}"`)
    expect(workflow.split(`cat supabase/migrations/${NAME}`)).toHaveLength(2)
  })

  it.each([
    '20261122120000_shift_live_events.sql',
    '20261210120000_shift_event_window.sql',
    '20261210170000_cancel_shift_event.sql',
    '20261220120000_shift_reopen_for_crew.sql',
  ])('runs after the last replay of %s', (older) => {
    expect(apply).toBeGreaterThan(workflow.lastIndexOf(`supabase/migrations/${older}`))
  })
})
