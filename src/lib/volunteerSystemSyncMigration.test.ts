import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const repoRoot = resolve(import.meta.dirname, '../..')
const VALUES_FILE = '20261216090000_volunteer_status_sync_values.sql'
const SYNC_FILE = '20261216090100_volunteer_system_sync.sql'
const DELETE_FILE = '20261216090110_delete_account_clears_volunteer_link.sql'
const DELETE_BASE_FILE = '20261109120000_feedback_card_title.sql'
const POWERS_FILE = '20261211090100_shift_manager_shift_powers.sql'

function readRepoFile(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), 'utf8')
}

const valuesMigration = readRepoFile(`supabase/migrations/${VALUES_FILE}`).toLowerCase()
const syncMigration = readRepoFile(`supabase/migrations/${SYNC_FILE}`).toLowerCase()
const deleteMigration = readRepoFile(`supabase/migrations/${DELETE_FILE}`).toLowerCase()
const workflow = readRepoFile('.github/workflows/deploy-edge-functions.yml')

function functionBody(name: string): string {
  const start = syncMigration.indexOf(`function public.${name}(`)
  expect(start, `function ${name} is missing`).toBeGreaterThanOrEqual(0)
  const next = syncMigration.indexOf('create or replace function', start + 10)
  return syncMigration.slice(start, next === -1 ? undefined : next)
}

function statementContaining(marker: string): string {
  const start = syncMigration.indexOf(marker)
  expect(start, `${marker} is missing`).toBeGreaterThanOrEqual(0)
  return syncMigration.slice(start, syncMigration.indexOf(';', start))
}

describe('status values migration', () => {
  it('adds temporarily_inactive only if missing', () => {
    expect(valuesMigration).toContain("add value if not exists 'temporarily_inactive'")
  })

  it('does not add a left status', () => {
    expect(valuesMigration).not.toMatch(/'left'/)
  })

  it('does not use the new value or create tables in the same file', () => {
    expect(valuesMigration).not.toContain('create table')
    expect(valuesMigration).not.toContain('create or replace function')
    const linesUsingNewValues = valuesMigration
      .split('\n')
      .filter((line) => /'temporarily_inactive'/.test(line))
    for (const line of linesUsingNewValues) {
      expect(line).toContain('add value if not exists')
    }
  })

  it('is not mixed into the main sync migration', () => {
    expect(syncMigration).not.toContain('add value')
  })
})

describe('profile link and override columns', () => {
  it('adds a unique callsign link', () => {
    expect(syncMigration).toMatch(/add column if not exists volunteer_system_callsign text\s+unique/)
  })

  it.each([
    'volunteer_system_synced_at timestamptz',
    'availability_override_at timestamptz',
    'availability_override_absence_ids text[]',
  ])('adds %s', (column) => {
    expect(syncMigration).toContain(`add column if not exists ${column}`)
  })
})

describe('status lock guard', () => {
  const body = () => functionBody('guard_volunteer_status')

  it('checks the old link, not the new one', () => {
    expect(body()).toContain('old.volunteer_system_callsign is not null')
    expect(body()).not.toContain('new.volunteer_system_callsign')
  })

  it('looks at auth.uid() so the service role passes', () => {
    expect(body()).toContain('auth.uid() is not null')
  })

  it('runs the lock before the admin bypass', () => {
    const lockAt = body().indexOf('old.volunteer_system_callsign')
    const adminAt = body().search(/has_role\(auth\.uid\(\), '(admin|super_admin)'\)/)
    expect(lockAt).toBeGreaterThanOrEqual(0)
    expect(adminAt).toBeGreaterThanOrEqual(0)
    expect(lockAt).toBeLessThan(adminAt)
  })

  it('only fires when the status changed', () => {
    expect(body()).toMatch(/new\.volunteer_status\s+is distinct from\s+old\.volunteer_status/)
  })

  it('raises an error with Hebrew text', () => {
    expect(body()).toMatch(/raise exception[^;]*[֐-׿]/)
  })
})

describe('link guard', () => {
  const body = () => functionBody('guard_volunteer_system_link')

  it('rejects client changes to both link columns', () => {
    expect(body()).toContain('auth.uid() is not null')
    expect(body()).toMatch(/new\.volunteer_system_callsign\s+is distinct from\s+old\.volunteer_system_callsign/)
    expect(body()).toMatch(/new\.volunteer_system_synced_at\s+is distinct from\s+old\.volunteer_system_synced_at/)
    expect(body()).toContain('raise exception')
  })

  it('is attached as a trigger on profiles', () => {
    expect(syncMigration).toMatch(
      /create trigger \w+\s+before (insert or )?update[^;]*on public\.profiles[^;]*guard_volunteer_system_link\(\)/,
    )
  })
})

describe('override capture in guard_profile_availability', () => {
  const body = () => functionBody('guard_profile_availability')

  it('records an override only for signed-in users', () => {
    expect(body()).toContain('auth.uid() is not null')
    expect(body()).toContain('new.availability_override_at := now()')
  })

  it('stores the ids of absences covering today for the old link', () => {
    expect(body()).toContain('availability_override_absence_ids')
    expect(body()).toContain('public.volunteer_absences')
    expect(body()).toContain('old.volunteer_system_callsign')
    expect(body()).not.toMatch(/\bcurrent_date\b/)
    expect(body()).toMatch(/starts_on\s*<=\s*(today|\(?\s*timezone\('asia\/jerusalem')/)
    expect(body()).toMatch(/ends_on\s*>=\s*(today|\(?\s*timezone\('asia\/jerusalem')/)
  })

  it('keeps old override values when the client did not change availability', () => {
    expect(body()).toContain('new.availability_override_at := old.availability_override_at')
    expect(body()).toContain(
      'new.availability_override_absence_ids := old.availability_override_absence_ids',
    )
  })
})

describe('new tables and row level security', () => {
  const TABLES = ['volunteer_absences', 'volunteer_sync_state', 'volunteer_sync_runs']

  it.each(TABLES)('creates %s idempotently with RLS on', (table) => {
    expect(syncMigration).toContain(`create table if not exists public.${table}`)
    expect(syncMigration).toContain(`alter table public.${table} enable row level security`)
  })

  it.each(TABLES)('has no insert, update, delete or all policy on %s', (table) => {
    const policies = syncMigration.match(new RegExp(`create policy [^;]*?on public\\.${table}\\b[^;]*;`, 'g')) ?? []
    for (const policy of policies) {
      expect(policy).toMatch(/\bfor select\b/)
    }
  })

  it.each(['volunteer_sync_state', 'volunteer_sync_runs'])('%s has no policy at all', (table) => {
    expect(syncMigration).not.toMatch(new RegExp(`create policy [^;]*?on public\\.${table}\\b`))
  })

  it('lets a person read own absences and admin, super_admin and shift_lead read all', () => {
    const policy = statementContaining('create policy volunteer_absences_select')
    expect(policy).toContain('to authenticated')
    expect(policy).toContain('volunteer_system_callsign')
    expect(policy).toContain('auth.uid()')
    for (const role of ['admin', 'super_admin', 'shift_lead']) {
      expect(policy).toContain(`has_role(auth.uid(), '${role}')`)
    }
  })

  it('indexes absences by callsign', () => {
    expect(syncMigration).toMatch(/create index if not exists \w+\s+on public\.volunteer_absences\s*\(callsign\)/)
  })

  it("defaults the sync mode to 'report'", () => {
    expect(syncMigration).toMatch(/mode text[^,]*default 'report'/)
  })
})

describe('count-drop failure counter', () => {
  it('is started, counted only for count-drop failures, reset by a good run and reported to the function', () => {
    expect(syncMigration).toMatch(/consecutive_count_drop_failures integer not null default 0/)
    expect(functionBody('volunteer_sync_fail')).toMatch(
      /consecutive_count_drop_failures \+ case when p_count_drop then 1 else 0 end/,
    )
    expect(functionBody('volunteer_sync_apply')).toMatch(/consecutive_count_drop_failures = 0/)
    expect(functionBody('volunteer_sync_begin')).toContain("'consecutive_count_drop_failures'")
  })
})

describe('sync RPCs', () => {
  const RPC_SIGNATURES = [
    'volunteer_sync_begin()',
    'volunteer_sync_apply(uuid, jsonb)',
    'volunteer_sync_fail(uuid, text, boolean)',
  ]

  it.each(RPC_SIGNATURES)('%s is security definer with a fixed search_path', (signature) => {
    const name = signature.slice(0, signature.indexOf('('))
    const body = functionBody(name)
    expect(body).toContain('security definer')
    expect(body).toContain('set search_path = public')
  })

  it.each(RPC_SIGNATURES)('%s is revoked from public, anon, authenticated and granted to service_role', (signature) => {
    expect(syncMigration).toMatch(
      new RegExp(
        `revoke (all|execute) on function public\\.${signature.replace(/[()]/g, '\\$&')}\\s+from public, anon, authenticated`,
      ),
    )
    expect(syncMigration).toContain(`grant execute on function public.${signature} to service_role`)
  })

  it('begin takes a lock of 3 minutes and returns null while it is held', () => {
    const body = functionBody('volunteer_sync_begin')
    expect(body).toContain('lock_until')
    expect(body).toContain("interval '3 minutes'")
    expect(body).toMatch(/lock_until\s*>\s*now\(\)/)
    expect(body).toContain('return null')
  })

  it('begin deletes run rows older than 30 days', () => {
    expect(functionBody('volunteer_sync_begin')).toMatch(
      /delete from public\.volunteer_sync_runs[^;]*interval '30 days'/,
    )
  })

  it('apply guards availability writes with the values the plan read', () => {
    const body = functionBody('volunteer_sync_apply')
    expect(body).toMatch(/availability_override_at\s+is not distinct from/)
    expect(body).toMatch(/available_from\s+is not distinct from/)
    expect(body).toMatch(/availability\s+is not distinct from/)
  })

  it('seeds the single sync state row', () => {
    expect(syncMigration).toMatch(
      /insert into public\.volunteer_sync_state[^;]*on conflict[^;]*do nothing/,
    )
  })

  it('apply writes to profiles only after a live mode check and always logs the run', () => {
    const body = functionBody('volunteer_sync_apply')
    const liveCheckAt = body.search(/\w*mode\s*(=|is not distinct from)\s*'live'/)
    const firstProfileUpdateAt = body.indexOf('update public.profiles')
    expect(liveCheckAt).toBeGreaterThanOrEqual(0)
    expect(firstProfileUpdateAt).toBeGreaterThan(liveCheckAt)
    expect(body).toContain('insert into public.volunteer_sync_runs')
    expect(body).toContain('update public.volunteer_sync_state')
  })

  it('apply replaces the stored absences', () => {
    const body = functionBody('volunteer_sync_apply')
    expect(body).toContain('delete from public.volunteer_absences')
    expect(body).toContain('insert into public.volunteer_absences')
  })

  it('apply reads links, statuses, availability and absences from the plan', () => {
    const body = functionBody('volunteer_sync_apply')
    for (const key of ['links', 'statuses', 'availability', 'absences']) {
      expect(body).toContain(`'${key}'`)
    }
  })
})

describe('deploy workflow', () => {
  function firstIndex(file: string): number {
    return workflow.indexOf(file)
  }

  function lastIndex(file: string): number {
    return workflow.lastIndexOf(file)
  }

  it.each([VALUES_FILE, SYNC_FILE, DELETE_FILE])('lists %s in the path triggers and the apply step', (file) => {
    expect(firstIndex(file)).toBeGreaterThanOrEqual(0)
    expect(firstIndex(file)).not.toBe(lastIndex(file))
  })

  it.each([VALUES_FILE, SYNC_FILE, DELETE_FILE])('lists %s before the shift manager powers file in both places', (file) => {
    expect(firstIndex(file)).toBeLessThan(firstIndex(POWERS_FILE))
    expect(lastIndex(file)).toBeLessThan(lastIndex(POWERS_FILE))
  })

  it('applies the status values before the sync migration', () => {
    expect(firstIndex(VALUES_FILE)).toBeLessThan(firstIndex(SYNC_FILE))
    expect(lastIndex(VALUES_FILE)).toBeLessThan(lastIndex(SYNC_FILE))
  })

  it('applies the account deletion fix after the sync migration and the older deletion file', () => {
    expect(firstIndex(DELETE_FILE)).toBeGreaterThan(firstIndex(SYNC_FILE))
    expect(lastIndex(DELETE_FILE)).toBeGreaterThan(lastIndex(SYNC_FILE))
    expect(firstIndex(DELETE_FILE)).toBeGreaterThan(firstIndex(DELETE_BASE_FILE))
    expect(lastIndex(DELETE_FILE)).toBeGreaterThan(lastIndex(DELETE_BASE_FILE))
  })
})

describe('account deletion', () => {
  const anonymise = deleteMigration.slice(
    deleteMigration.indexOf('update public.profiles set'),
    deleteMigration.indexOf('where id = p_user_id;', deleteMigration.indexOf('update public.profiles set')),
  )

  it.each([
    'volunteer_system_callsign',
    'volunteer_system_synced_at',
    'availability_override_at',
    'availability_override_absence_ids',
  ])('clears %s on the anonymised profile', (column) => {
    expect(anonymise).toMatch(new RegExp(`${column}\\s*=\\s*null`))
  })

  it('stays service role only', () => {
    expect(deleteMigration).toContain('grant execute on function public.delete_user_account(uuid) to service_role')
  })
})

describe('replay on a database that already has the sync tables', () => {
  const sql = syncMigration

  it('adds the count-drop column even when the state table already exists', () => {
    expect(sql).toMatch(
      /alter table public\.volunteer_sync_state\s+add column if not exists consecutive_count_drop_failures integer not null default 0/,
    )
  })

  it('drops the two-argument fail function before creating the three-argument one', () => {
    const dropAt = sql.indexOf('drop function if exists public.volunteer_sync_fail(uuid, text);')
    const createAt = sql.indexOf('create or replace function public.volunteer_sync_fail(')
    expect(dropAt).toBeGreaterThan(-1)
    expect(dropAt).toBeLessThan(createAt)
  })
})
