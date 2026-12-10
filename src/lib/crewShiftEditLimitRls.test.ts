import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CREW_EDIT_LIMIT_DAYS } from './shiftCrewEditLimit'

const srcDir = resolve(import.meta.dirname)
const MIGRATION_NAME = '20261209130000_crew_shift_edit_30_days.sql'
const migration = readFileSync(resolve(srcDir, '../../supabase/migrations', MIGRATION_NAME), 'utf8')
const workflow = readFileSync(
  resolve(srcDir, '../../.github/workflows/deploy-edge-functions.yml'),
  'utf8',
)

function functionBody(name: string): string {
  const start = migration.indexOf(`function public.${name}(`)
  expect(start, `function ${name} is missing`).toBeGreaterThanOrEqual(0)
  const next = migration.indexOf('create or replace function', start + 1)
  return migration.slice(start, next === -1 ? undefined : next)
}

describe('shift_open_for_crew', () => {
  it('closes 30 days after the end, not 48 hours', () => {
    expect(functionBody('shift_open_for_crew')).toContain("now() < s.ends_at + interval '30 days'")
    expect(migration).not.toContain('48 hours')
  })
})

describe('can_edit_shift_as_assigned', () => {
  const body = () => functionBody('can_edit_shift_as_assigned')

  it('keeps the assignment check and the from-date rule', () => {
    expect(body()).toContain('is_assigned_to_shift')
    expect(body()).toContain("s.shift_date <= (timezone('Asia/Jerusalem', now()))::date")
  })

  it('stops a shift without hours 30 days after its date', () => {
    expect(body()).toContain("(timezone('Asia/Jerusalem', now()))::date <= s.shift_date + 30")
  })
})

describe('crew_may_write_event', () => {
  const body = () => functionBody('crew_may_write_event')

  it('keeps the unrestricted user and the events without a shift', () => {
    expect(body()).toContain('is_shift_unrestricted_user()')
    expect(body()).toMatch(
      /shift_id is null|not exists \(\s*select 1\s+from public\.events e\s+join public\.shifts s on s\.id = e\.shift_id/i,
    )
  })

  it('no longer lets every shift with hours or legacy shift through without a limit', () => {
    const unlimitedBranch =
      /not exists \(\s*select 1\s+from public\.events e\s+join public\.shifts s on s\.id = e\.shift_id\s+where e\.id = p_event_id and s\.starts_at is not null\s*\)/i
    expect(body()).not.toMatch(unlimitedBranch)
  })

  it('limits events on a shift without hours to 30 days after its date', () => {
    expect(body()).toContain('s.shift_date + 30')
  })
})

describe('save_shift_born_event_fill', () => {
  const body = () => functionBody('save_shift_born_event_fill')

  it('keeps the argument and the two crew texts', () => {
    expect(body()).toContain('p_on_site_patrol text')
    expect(body()).toContain('ניתן לתעד החל מתאריך המשמרת.')
    expect(body()).toContain('התיעוד כבר הושלם. רק אחמ״ש יכול לערוך.')
  })

  it('refuses crew on a shift without hours after shift_date + 30', () => {
    const text = body()
    const limit = text.indexOf('shift_date + 30')
    expect(limit).toBeGreaterThanOrEqual(0)
    expect(text.indexOf('raise_crew_window_closed', limit)).toBeGreaterThan(limit)
  })

  it('does not drop any function', () => {
    expect(migration).not.toMatch(/drop function/i)
  })
})

describe('what the migration leaves alone', () => {
  it.each([
    'my_current_shift',
    'raise_crew_window_closed',
    'is_shift_unrestricted_user',
  ])('does not define %s', (name) => {
    expect(migration).not.toContain(`function public.${name}(`)
  })

  it('defines no policy', () => {
    expect(migration).not.toMatch(/create policy/i)
    expect(migration).not.toMatch(/alter policy/i)
  })
})

describe('the TypeScript limit matches the SQL', () => {
  it('uses the same number of days', () => {
    expect(migration).toContain(`interval '${CREW_EDIT_LIMIT_DAYS} days'`)
    expect(migration).toContain(`shift_date + ${CREW_EDIT_LIMIT_DAYS}`)
  })
})

describe('the deploy workflow', () => {
  const pathLine = `"supabase/migrations/${MIGRATION_NAME}"`

  it('lists the file under paths', () => {
    expect(workflow).toContain(pathLine)
  })

  it('applies it after the super admin step and after the live shifts replay', () => {
    const apply = workflow.indexOf(`-f supabase/migrations/${MIGRATION_NAME}`)
    expect(apply).toBeGreaterThan(workflow.indexOf('name: Reapply live shifts migration'))
    expect(apply).toBeGreaterThan(workflow.indexOf('name: Apply super admin shift access'))
    expect(workflow).toContain('name: Apply crew 30-day shift edit limit')
  })
})

describe('shift event window migration', () => {
  const NAME = '20261210120000_shift_event_window.sql'
  const windowMigration = readFileSync(resolve(srcDir, '../../supabase/migrations', NAME), 'utf8')
  const windowBody = (name: string) => {
    const start = windowMigration.indexOf(`function public.${name}(`)
    expect(start, `function ${name} is missing`).toBeGreaterThanOrEqual(0)
    const next = windowMigration.indexOf('create or replace function', start + 1)
    return windowMigration.slice(start, next === -1 ? undefined : next)
  }

  it('opens shift_open_for_crew 30 minutes early and closes it 30 days after the end', () => {
    const body = windowBody('shift_open_for_crew')
    expect(body).toContain("now() >= s.starts_at - interval '30 minutes'")
    expect(body).toContain("now() < s.ends_at + interval '30 days'")
  })

  it('checks the window in create_shift_event for every caller', () => {
    const body = windowBody('create_shift_event')
    const check = body.indexOf('shift_event_window_open')
    expect(check).toBeGreaterThanOrEqual(0)
    const unrestricted = body.indexOf('is_shift_unrestricted_user')
    // The unrestricted check is only the assignment gate; the window check is its own statement.
    const gateEnd = body.indexOf('end if;', unrestricted)
    expect(check).toBeGreaterThan(gateEnd)
    expect(body).toContain('raise_crew_window_closed')
  })

  it('keeps shift_event_window_open for definer functions only', () => {
    expect(windowMigration).toContain(
      'revoke all on function public.shift_event_window_open(uuid) from public, anon, authenticated;',
    )
    expect(windowMigration).not.toMatch(/grant execute on function public\.shift_event_window_open/)
  })

  it('applies after the crew 30-day step and after both live-shift replays', () => {
    const apply = workflow.indexOf(`-f supabase/migrations/${NAME}`)
    expect(workflow).toContain(`"supabase/migrations/${NAME}"`)
    expect(workflow).toContain('name: Apply shift event window')
    expect(apply).toBeGreaterThan(workflow.indexOf('name: Apply crew 30-day shift edit limit'))
    expect(apply).toBeGreaterThan(workflow.indexOf('name: Reapply live shifts migration'))
    const lastReplay = workflow.lastIndexOf('replay_with_live_shifts supabase/migrations/')
    expect(apply).toBeGreaterThan(lastReplay)
  })
})
