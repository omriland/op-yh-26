import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const repoRoot = resolve(import.meta.dirname, '../..')
const migrationsDir = resolve(repoRoot, 'supabase/migrations')

const ENUM_FILE = '20261211090000_shift_manager_role_enum.sql'
const POWERS_FILE = '20261211090100_shift_manager_shift_powers.sql'

const enumMigration = readMigration(ENUM_FILE)
const powersMigration = readMigration(POWERS_FILE)
const workflow = readFileSync(
  resolve(repoRoot, '.github/workflows/deploy-edge-functions.yml'),
  'utf8',
)

function readMigration(name: string): string {
  return readFileSync(resolve(migrationsDir, name), 'utf8')
}

function squash(sql: string): string {
  return sql.replace(/\s+/g, ' ').trim()
}

function withoutSqlComments(sql: string): string {
  return sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
}

/** The whole `create or replace function ... $$;` statement of one function. */
function functionStatement(sql: string, name: string): string {
  const start = sql.indexOf(`create or replace function public.${name}(`)
  expect(start, `create or replace function public.${name} is missing`).toBeGreaterThanOrEqual(0)
  const bodyStart = sql.indexOf('$$', start)
  const bodyEnd = sql.indexOf('$$;', bodyStart + 2)
  expect(bodyEnd, `function ${name} has no closing $$;`).toBeGreaterThan(bodyStart)
  return sql.slice(start, bodyEnd + 3)
}

interface RecreatedFunction {
  name: string
  sourceFile: string
  /** Every difference from the source body, in source text. */
  replacements: Array<[from: string, to: string]>
}

const ODOMETER_OLD_MESSAGE = "'ברכב פרטי רק מנהל מעדכן את מד האוץ.'"
const ODOMETER_NEW_MESSAGE = "'ברכב פרטי רק מנהל או מנהל משמרות מעדכנים את מד האוץ.'"

const OTHER_LEAD_GATE_OLD =
  "and not public.has_role(auth.uid(), 'admin') and not public.has_role(auth.uid(), 'super_admin') and v_shift.shift_lead_id"
const OTHER_LEAD_GATE_NEW = 'and not public.has_shift_manager_powers() and v_shift.shift_lead_id'

const RECREATED: RecreatedFunction[] = [
  {
    name: 'set_shift_born_event_type',
    sourceFile: '20261106160000_super_admin_reopen_log_and_shift_event_type.sql',
    replacements: [
      [
        "not public.has_role(auth.uid(), 'super_admin')",
        'not public.has_shift_manager_powers()',
      ],
    ],
  },
  {
    name: 'enforce_personal_car_odometer_admin',
    sourceFile: '20261209130100_personal_car_odometer_admin_only.sql',
    replacements: [
      [
        "if public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin') then",
        'if public.has_shift_manager_powers() then',
      ],
      [ODOMETER_OLD_MESSAGE, ODOMETER_NEW_MESSAGE],
    ],
  },
  {
    name: 'keep_shift_created_by',
    sourceFile: '20261127120000_lead_delete_own_shift.sql',
    replacements: [
      [
        "not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin'))",
        'not public.has_shift_manager_powers()',
      ],
    ],
  },
  {
    name: 'delete_empty_shift_event',
    sourceFile: '20261202150000_delete_empty_shift_event_on_shift.sql',
    replacements: [[OTHER_LEAD_GATE_OLD, OTHER_LEAD_GATE_NEW]],
  },
  {
    name: 'sync_shift_born_events',
    sourceFile: '20261122120000_shift_live_events.sql',
    replacements: [[OTHER_LEAD_GATE_OLD, OTHER_LEAD_GATE_NEW]],
  },
  {
    name: 'delete_event',
    sourceFile: '20261103100000_shift_born_events_hardening.sql',
    replacements: [
      [
        "v_allowed := true; elsif public.has_role(auth.uid(), 'shift_lead')",
        "v_allowed := true; elsif public.has_shift_manager_powers() and v_origin = 'shift' then v_allowed := true; elsif public.has_role(auth.uid(), 'shift_lead')",
      ],
    ],
  },
]

describe('shift manager enum migration', () => {
  const statements = squash(withoutSqlComments(enumMigration))

  it('adds the shift_manager value with if not exists', () => {
    expect(statements).toBe("alter type public.app_role add value if not exists 'shift_manager';")
  })

  it('does not use the new value in the same file', () => {
    const uses = statements.match(/shift_manager/g) ?? []
    expect(uses).toHaveLength(1)
    expect(statements).not.toMatch(/has_role|insert|update|create/i)
  })
})

describe('has_shift_manager_powers', () => {
  const helperSql = () => squash(functionStatement(powersMigration, 'has_shift_manager_powers'))

  it('is true for exactly admin, super_admin and shift_manager', () => {
    const normalized = helperSql()
    for (const role of ['admin', 'super_admin', 'shift_manager']) {
      expect(normalized, `role ${role} is missing`).toContain(`'${role}'`)
    }
    const roleLiterals = normalized.match(/'[a-z_]+'/g) ?? []
    expect([...new Set(roleLiterals)].sort()).toEqual(["'admin'", "'shift_manager'", "'super_admin'"])
  })

  it('reads the signed-in user, never a caller-chosen id', () => {
    const normalized = helperSql()
    expect(normalized).toContain('auth.uid()')
    expect(normalized).toMatch(/has_shift_manager_powers\(\) returns boolean/)
  })

  it('is stable, security definer, with a fixed search_path', () => {
    const normalized = helperSql()
    expect(normalized).toMatch(/\bstable\b/)
    expect(normalized).toMatch(/security definer/)
    expect(normalized).toMatch(/set search_path = public/)
  })

  it('is executable by signed-in users only, not by anon or public', () => {
    const sql = squash(powersMigration)
    expect(sql).toContain(
      'revoke all on function public.has_shift_manager_powers() from public, anon;',
    )
    expect(sql).toContain(
      'grant execute on function public.has_shift_manager_powers() to authenticated, service_role;',
    )
    expect(sql).not.toMatch(
      /grant execute on function public\.has_shift_manager_powers\(\) to [^;]*\banon\b/,
    )
  })
})

describe('shift manager powers migration', () => {
  it('runs in one transaction with a lock timeout', () => {
    const sql = withoutSqlComments(powersMigration)
    expect(sql).toMatch(/^\s*begin;/)
    expect(sql).toMatch(/set local lock_timeout = '5s';/)
    expect(sql.trimEnd()).toMatch(/commit;$/)
  })

  it('does not add the enum value (it must be committed by its own file first)', () => {
    expect(withoutSqlComments(powersMigration)).not.toMatch(/alter type/i)
  })

  it('stops with a clear error, before any change, when the enum value is not there yet', () => {
    const sql = squash(withoutSqlComments(powersMigration))
    const guard = sql.indexOf("e.enumlabel = 'shift_manager'")
    expect(guard, 'no pg_enum check for shift_manager').toBeGreaterThanOrEqual(0)
    expect(sql.slice(guard)).toMatch(/^[^;]*raise exception/)
    expect(guard).toBeLessThan(sql.indexOf('create or replace function'))
  })

  it('warns that a later file recreating these functions must run after this step', () => {
    const header = powersMigration
      .split('\n')
      .filter((line) => line.startsWith('--'))
      .join('\n')
    expect(header).toMatch(/must run after/i)
  })

  it.each(RECREATED)('recreates $name and its gate calls the helper', ({ name }) => {
    const statement = functionStatement(powersMigration, name)
    expect(statement).toContain('has_shift_manager_powers()')
  })

  it.each(RECREATED)(
    '$name equals its latest source body except the role lines',
    ({ name, sourceFile, replacements }) => {
      const source = squash(functionStatement(readMigration(sourceFile), name))
      let expected = source
      for (const [from, to] of replacements) {
        expect(expected, `source of ${name} no longer contains: ${from}`).toContain(from)
        expected = expected.split(from).join(to)
      }
      expect(squash(functionStatement(powersMigration, name))).toBe(expected)
    },
  )

  it.each(RECREATED)('$name is not redefined by a file after its source', ({ name, sourceFile }) => {
    const definers = readdirSync(migrationsDir)
      .filter((file) => file.endsWith('.sql') && file !== POWERS_FILE)
      .filter((file) => readMigration(file).includes(`create or replace function public.${name}(`))
      .sort()
    expect(definers.at(-1)).toBe(sourceFile)
  })

  it('grants a shift manager delete_event only on events opened from a shift', () => {
    const statement = squash(functionStatement(powersMigration, 'delete_event'))
    const uses = statement.match(/has_shift_manager_powers\(\)/g) ?? []
    expect(uses).toHaveLength(1)
    expect(statement).toMatch(
      /elsif public\.has_shift_manager_powers\(\) and v_origin = 'shift' then v_allowed := true;/,
    )
  })

  it('still refuses to change the type of an event that is not from a shift', () => {
    const statement = squash(functionStatement(powersMigration, 'set_shift_born_event_type'))
    expect(statement).toContain("v_event.origin is distinct from 'shift'")
    expect(statement).toMatch(
      /if auth\.uid\(\) is null or not public\.has_shift_manager_powers\(\) then raise exception/,
    )
  })

  it('keeps the new odometer message and drops the old one', () => {
    const sql = squash(powersMigration)
    expect(sql).toContain(ODOMETER_NEW_MESSAGE)
    expect(sql).not.toContain(ODOMETER_OLD_MESSAGE)
  })

  it('keeps grants on the recreated rpc functions', () => {
    const sql = squash(powersMigration)
    expect(sql).toContain(
      'revoke all on function public.set_shift_born_event_type(uuid, uuid, timestamptz) from public, anon;',
    )
    expect(sql).toContain(
      'grant execute on function public.set_shift_born_event_type(uuid, uuid, timestamptz) to authenticated;',
    )
    expect(sql).toContain(
      'revoke all on function public.delete_empty_shift_event(uuid) from public, anon;',
    )
    expect(sql).toContain(
      'grant execute on function public.delete_empty_shift_event(uuid) to authenticated;',
    )
  })
})

describe('deploy workflow', () => {
  const stepStart = (name: string) => {
    const index = workflow.indexOf(`- name: ${name}`)
    expect(index, `step "${name}" is missing`).toBeGreaterThanOrEqual(0)
    return index
  }

  it('lists both files under paths', () => {
    const paths = workflow.slice(workflow.indexOf('paths:'), workflow.indexOf('workflow_dispatch:'))
    expect(paths).toContain(`"supabase/migrations/${ENUM_FILE}"`)
    expect(paths).toContain(`"supabase/migrations/${POWERS_FILE}"`)
  })

  it('applies the enum step, then the powers step, after the odometer guard and before the deploy', () => {
    const guard = stepStart('Apply private-car odometer guard')
    const role = stepStart('Apply shift manager role')
    const powers = stepStart('Apply shift manager shift powers')
    const deploy = stepStart('Deploy functions')
    expect(guard).toBeLessThan(role)
    expect(role).toBeLessThan(powers)
    expect(powers).toBeLessThan(deploy)
  })

  it('guards both steps like the steps around them', () => {
    const guarded = `if: \${{ !cancelled() && steps.creds.outputs.present == 'true' }}`
    const role = workflow.slice(
      stepStart('Apply shift manager role'),
      stepStart('Apply shift manager shift powers'),
    )
    const powers = workflow.slice(
      stepStart('Apply shift manager shift powers'),
      stepStart('Deploy functions'),
    )
    expect(role).toContain(guarded)
    expect(powers).toContain(guarded)
  })

  it('runs each file in its own step with supabase db query', () => {
    const role = workflow.slice(
      stepStart('Apply shift manager role'),
      stepStart('Apply shift manager shift powers'),
    )
    const powers = workflow.slice(
      stepStart('Apply shift manager shift powers'),
      stepStart('Deploy functions'),
    )
    const command = (file: string) =>
      `supabase db query --linked --project-ref rtvizpsfvtjowbimugns \\\n            -f supabase/migrations/${file}`
    expect(role).toContain(command(ENUM_FILE))
    expect(role).not.toContain(POWERS_FILE)
    expect(powers).toContain(command(POWERS_FILE))
    expect(powers).not.toContain(ENUM_FILE)
  })

  it('runs no other migration after the powers step, so nothing undoes it', () => {
    const afterPowers = workflow.slice(
      stepStart('Apply shift manager shift powers'),
      stepStart('Deploy functions'),
    )
    const files = afterPowers.match(/supabase\/migrations\/[^\s"]+\.sql/g) ?? []
    expect(files).toEqual([`supabase/migrations/${POWERS_FILE}`])
  })
})
