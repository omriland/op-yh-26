import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const migrationsDir = resolve(import.meta.dirname, '../../supabase/migrations')
const NAME = '20261220120000_shift_reopen_for_crew.sql'
const migration = readFileSync(resolve(migrationsDir, NAME), 'utf8')
const cancelMigration = readFileSync(
  resolve(migrationsDir, '20261210170000_cancel_shift_event.sql'),
  'utf8',
)
const workflow = readFileSync(
  resolve(import.meta.dirname, '../../.github/workflows/deploy-edge-functions.yml'),
  'utf8',
)

function functionBody(source: string, name: string): string {
  const start = source.indexOf(`function public.${name}(`)
  expect(start, `function ${name} is missing`).toBeGreaterThanOrEqual(0)
  const next = source.indexOf('create or replace function', start + 1)
  return source.slice(start, next === -1 ? undefined : next)
}

const REOPEN_CLAUSE = 'crew_reopened_until is not null and now() < s.crew_reopened_until'

describe('the reopen columns', () => {
  it('adds the three nullable columns to shifts', () => {
    expect(migration).toContain('add column if not exists crew_reopened_until timestamptz')
    expect(migration).toContain('add column if not exists crew_reopened_by uuid')
    expect(migration).toContain('add column if not exists crew_reopened_at timestamptz')
    expect(migration).not.toMatch(/not null default/i)
  })

  it('keeps the helper private to the database functions', () => {
    expect(migration).toContain(
      'revoke all on function public.shift_reopen_active(uuid) from public, anon, authenticated;',
    )
    expect(migration).not.toMatch(/grant execute on function public\.shift_reopen_active/)
  })
})

describe('the guard trigger', () => {
  const body = () => functionBody(migration, 'guard_shift_crew_reopen')

  it('lets a change through only from the two functions or with no signed-in user', () => {
    expect(body()).toContain("current_setting('yahpaz.shift_reopen_rpc', true) = '1'")
    expect(body()).toContain("auth.uid() is null and coalesce(auth.role(), '') <> 'anon'")
    expect(body()).toContain("raise exception 'אין הרשאה'")
  })

  it('leaves updates that do not touch the columns alone', () => {
    expect(body()).toContain('new.crew_reopened_until is not distinct from old.crew_reopened_until')
    expect(body()).toContain('new.crew_reopened_by is not distinct from old.crew_reopened_by')
    expect(body()).toContain('new.crew_reopened_at is not distinct from old.crew_reopened_at')
  })

  it('runs before insert and update on shifts', () => {
    expect(migration).toMatch(
      /create trigger guard_shift_crew_reopen\s+before insert or update on public\.shifts\s+for each row/,
    )
  })
})

describe('the crew window helpers', () => {
  it.each(['shift_open_for_crew', 'shift_event_window_open'])(
    '%s keeps the 30 minutes before the start and adds the reopen window',
    (name) => {
      const body = functionBody(migration, name)
      expect(body).toContain("now() >= s.starts_at - interval '30 minutes'")
      expect(body).toContain("now() < s.ends_at + interval '30 days'")
      expect(body).toContain(REOPEN_CLAUSE)
    },
  )

  it('shift_open_for_crew keeps the assignment check', () => {
    const body = functionBody(migration, 'shift_open_for_crew')
    expect(body).toContain('auth.uid() is not null')
    expect(body).toContain('is_assigned_to_shift')
  })

  it('shift_event_window_open stays private', () => {
    expect(migration).toContain(
      'revoke all on function public.shift_event_window_open(uuid) from public, anon, authenticated;',
    )
  })

  it('can_edit_shift_as_assigned keeps the date rule and adds the window to a shift without hours', () => {
    const body = functionBody(migration, 'can_edit_shift_as_assigned')
    expect(body).toContain('is_assigned_to_shift')
    expect(body).toContain("s.shift_date <= (timezone('Asia/Jerusalem', now()))::date")
    expect(body).toContain("(timezone('Asia/Jerusalem', now()))::date <= s.shift_date + 30")
    expect(body).toContain(REOPEN_CLAUSE)
    expect(body).toContain('public.shift_open_for_crew(s.id)')
  })

  it('crew_may_write_event keeps every branch and adds the window to a shift without hours', () => {
    const body = functionBody(migration, 'crew_may_write_event')
    expect(body).toContain('is_shift_unrestricted_user()')
    expect(body).toContain('s.shift_date + 30')
    expect(body).toContain(REOPEN_CLAUSE)
    expect(body).toContain('public.shift_open_for_crew(e.shift_id)')
    expect(migration).toContain('revoke all on function public.crew_may_write_event(uuid) from public, anon;')
  })
})

describe('save_shift_born_event_fill', () => {
  const latest = () => functionBody(cancelMigration, 'save_shift_born_event_fill')
  const body = () => functionBody(migration, 'save_shift_born_event_fill')

  it('keeps the signature and the grants of the latest body', () => {
    const signature = (text: string) => text.slice(0, text.indexOf('returns timestamp with time zone'))
    expect(signature(body())).toBe(signature(latest()))
    expect(migration).toContain('p_on_site_patrol text')
    expect(migration).toContain('to authenticated;')
  })

  it('keeps the cancelled-event refusal and the crew texts', () => {
    expect(body()).toContain("raise exception 'event_cancelled'")
    expect(body()).toContain('ניתן לתעד החל מתאריך המשמרת.')
    expect(body()).toContain('התיעוד כבר הושלם. רק אחמ״ש יכול לערוך.')
    expect(body()).toContain('לא ניתן לפתוח מחדש את האירוע.')
  })

  it('lets a reopen window lift the 30-day refusal and the done lock on a shift without hours', () => {
    const text = body()
    expect(text).toContain('public.shift_reopen_active(s.id)')
    expect(text).toContain('v_reopen := (v_shift_is_live or v_window_reopened)')
    expect(text).toMatch(/if not v_window_reopened\s+and exists \([\s\S]*shift_date \+ 30/)
    expect(text).toContain("if v_event.status = 'done' and not v_window_reopened then")
  })

  it('still refuses a reopen of a cancelled event before anything is written', () => {
    const text = body()
    expect(text.indexOf("raise exception 'event_cancelled'")).toBeLessThan(text.indexOf('update public.events'))
  })
})

describe('reopen_shift_for_crew', () => {
  const body = () => functionBody(migration, 'reopen_shift_for_crew')

  it('is for a super admin only', () => {
    expect(body()).toContain("auth.uid() is null or not public.has_role(auth.uid(), 'super_admin')")
    expect(migration).toContain(
      'revoke all on function public.reopen_shift_for_crew(uuid, integer, uuid[]) from public, anon;',
    )
  })

  it('refuses a shift that is not closed, unless its window is still open, and days outside 1 to 30', () => {
    expect(body()).toContain(
      "v_shift.status is distinct from 'closed' and not public.shift_reopen_active(p_shift_id)",
    )
    expect(body()).toContain('p_days < 1 or p_days > 30')
    expect(body().indexOf('p_days < 1')).toBeLessThan(body().indexOf('from public.shifts where id = p_shift_id'))
  })

  it('locks the listed events before the shift', () => {
    const text = body()
    expect(text.indexOf('order by e.id')).toBeGreaterThan(0)
    expect(text.indexOf('order by e.id')).toBeLessThan(text.indexOf('from public.shifts where id = p_shift_id'))
  })

  it('does not lock the reopened events in as אחמ״ש משני, and resets the bypass setting', () => {
    const text = body()
    expect(text.indexOf("set_config('yahpaz.skip_auto_secondary', '1', true)")).toBeGreaterThan(0)
    expect(text.indexOf("set_config('yahpaz.skip_auto_secondary', '1', true)")).toBeLessThan(
      text.indexOf('update public.events'),
    )
    expect(text).toContain("set_config('yahpaz.shift_reopen_rpc', '', true)")
  })

  it('checks every listed event before it writes anything', () => {
    const text = body()
    const firstWrite = text.indexOf('update public.shifts')
    for (const check of [
      "v_event.origin is distinct from 'shift'",
      'v_event.shift_id is distinct from p_shift_id',
      'if v_event.is_cancelled then',
      "v_event.status is distinct from 'done'",
    ]) {
      const at = text.indexOf(check)
      expect(at, check).toBeGreaterThanOrEqual(0)
      expect(at, check).toBeLessThan(firstWrite)
    }
  })

  it('writes the window, and only status and crew rows of the listed events', () => {
    const text = body()
    expect(text).toContain("set_config('yahpaz.shift_reopen_rpc', '1', true)")
    expect(text).toContain('crew_reopened_by = auth.uid()')
    expect(text).toContain("set status = 'in_progress'")
    expect(text).toContain("set status = 'pending'")
    expect(text).not.toMatch(/odometer|notes|starts_at\s*=|ends_at\s*=|is_cancelled\s*=/)
  })
})

describe('close_shift_reopen', () => {
  it('is for a super admin only and only ends a window that is still open', () => {
    const body = functionBody(migration, 'close_shift_reopen')
    expect(body).toContain("auth.uid() is null or not public.has_role(auth.uid(), 'super_admin')")
    expect(body).toContain('crew_reopened_until = now()')
    expect(body).toContain('crew_reopened_until > now()')
    expect(body).toContain("set_config('yahpaz.shift_reopen_rpc', '', true)")
    expect(migration).toContain('revoke all on function public.close_shift_reopen(uuid) from public, anon;')
  })
})

describe('what the migration leaves alone', () => {
  it.each([
    'create_shift_event',
    'cancel_shift_event',
    'delete_empty_shift_event',
    'sync_shift_born_events',
    'set_shift_born_event_type',
    'enforce_personal_car_odometer_admin',
    'keep_shift_created_by',
    'delete_event',
    'has_shift_manager_powers',
    'enforce_shift_identity_edit',
    'refresh_shift_log_status',
    'reopen_responder_log',
  ])('does not define %s', (name) => {
    expect(migration).not.toContain(`function public.${name}(`)
  })

  it('defines no policy and drops nothing', () => {
    expect(migration).not.toMatch(/create policy/i)
    expect(migration).not.toMatch(/alter policy/i)
    expect(migration).not.toMatch(/drop (function|table|column)/i)
  })
})

describe('the deploy workflow', () => {
  const apply = () => workflow.indexOf(`-f supabase/migrations/${NAME}`)

  it('lists the file under paths', () => {
    expect(workflow).toContain(`"supabase/migrations/${NAME}"`)
  })

  it('applies it once, in its own step after the cancel step and every replay', () => {
    expect(workflow.split(`-f supabase/migrations/${NAME}`)).toHaveLength(2)
    expect(workflow).toContain('name: Apply shift reopen for crew')
    expect(apply()).toBeGreaterThan(workflow.indexOf('name: Apply cancel shift event'))
    expect(apply()).toBeGreaterThan(workflow.indexOf('name: Reapply live shifts migration'))
    expect(apply()).toBeGreaterThan(workflow.indexOf('name: Apply crew 30-day shift edit limit'))
    expect(apply()).toBeGreaterThan(workflow.indexOf('name: Apply shift event window'))
    expect(apply()).toBeGreaterThan(workflow.lastIndexOf('replay_with_live_shifts supabase/migrations/'))
  })

  it('leaves the shift manager powers step as the last migration step', () => {
    const powers = workflow.indexOf('name: Apply shift manager shift powers')
    expect(powers).toBeGreaterThan(apply())
    const afterPowers = workflow.slice(powers)
    expect(afterPowers.match(/-f supabase\/migrations\//g)).toHaveLength(1)
  })
})
