import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const srcDir = resolve(import.meta.dirname)
const MIGRATION_NAME = '20261209120000_super_admin_shift_access.sql'
const SUPER_ADMIN_CHECK = "public.has_role(auth.uid(), 'super_admin')"

const ADMIN_CHECK = "public.has_role(auth.uid(), 'admin')"
const SHIFT_LEAD_CHECK = "public.has_role(auth.uid(), 'shift_lead')"

const POLICY_TABLE: Record<string, string> = {
  shifts_select: 'shifts',
  shift_responders_select: 'shift_responders',
  shift_events_select: 'shift_events',
  shift_event_type_counts_select: 'shift_event_type_counts',
  shift_treated_vehicle_counts_select: 'shift_treated_vehicle_counts',
  shifts_update_lead_admin: 'shifts',
  shift_responders_write_lead_admin: 'shift_responders',
  shift_events_write_lead_admin: 'shift_events',
  shift_event_type_counts_write_lead_admin: 'shift_event_type_counts',
  shift_treated_vehicle_counts_write_lead_admin: 'shift_treated_vehicle_counts',
}
const SELECT_POLICIES = Object.keys(POLICY_TABLE).filter((name) => name.endsWith('_select'))
const UPDATE_POLICIES = ['shifts_update_lead_admin']
const ALL_WRITE_POLICIES = Object.keys(POLICY_TABLE).filter((name) =>
  name.endsWith('_write_lead_admin'),
)
const WRITE_POLICIES = [...UPDATE_POLICIES, ...ALL_WRITE_POLICIES]
const ALL_POLICIES = [...SELECT_POLICIES, ...WRITE_POLICIES]

function commandFor(policyName: string): string {
  if (SELECT_POLICIES.includes(policyName)) return 'select'
  if (UPDATE_POLICIES.includes(policyName)) return 'update'
  return 'all'
}

const migration = readFileSync(resolve(srcDir, '../../supabase/migrations', MIGRATION_NAME), 'utf8')
const workflow = readFileSync(
  resolve(srcDir, '../../.github/workflows/deploy-edge-functions.yml'),
  'utf8',
)

function createStatement(policyName: string): string {
  const start = migration.indexOf(`create policy ${policyName}`)
  expect(start, `create policy ${policyName} is missing`).toBeGreaterThanOrEqual(0)
  const end = migration.indexOf(';', start)
  expect(end, `create policy ${policyName} has no closing semicolon`).toBeGreaterThan(start)
  return migration.slice(start, end)
}

function usingPart(statement: string): string {
  return statement.slice(statement.indexOf('using ('), statement.indexOf('with check ('))
}

function withCheckPart(statement: string): string {
  return statement.slice(statement.indexOf('with check ('))
}

describe('super admin shift access migration', () => {
  it.each(ALL_POLICIES)('drops %s on its own table', (policyName) => {
    const table = POLICY_TABLE[policyName]
    expect(migration).toContain(`drop policy if exists ${policyName} on public.${table};`)
  })

  it.each(ALL_POLICIES)('recreates %s on its own table with its own command', (policyName) => {
    const table = POLICY_TABLE[policyName]
    const header = new RegExp(
      `create policy ${policyName} on public\\.${table}\\s+for ${commandFor(policyName)} to authenticated`,
    )
    expect(createStatement(policyName)).toMatch(header)
  })

  it.each(SELECT_POLICIES)('%s keeps super_admin, admin and shift_lead in using', (policyName) => {
    const statement = createStatement(policyName)
    expect(statement).toContain(SUPER_ADMIN_CHECK)
    expect(statement).toContain(ADMIN_CHECK)
    expect(statement).toContain(SHIFT_LEAD_CHECK)
  })

  it.each(WRITE_POLICIES)(
    '%s has super_admin, admin and shift_lead in both using and with check',
    (policyName) => {
      const statement = createStatement(policyName)
      expect(statement).toContain('using (')
      expect(statement).toContain('with check (')
      for (const part of [usingPart(statement), withCheckPart(statement)]) {
        expect(part).toContain(SUPER_ADMIN_CHECK)
        expect(part).toContain(ADMIN_CHECK)
        expect(part).toContain(SHIFT_LEAD_CHECK)
      }
    },
  )

  it('shift_responders_select reads the crew through is_assigned_to_shift, not its own table', () => {
    const statement = createStatement('shift_responders_select')
    expect(statement).toContain('public.is_assigned_to_shift(shift_id)')
    expect(statement).not.toContain('from public.shift_responders')
  })

  it.each(SELECT_POLICIES.filter((name) => name !== 'shift_responders_select'))(
    '%s keeps the assigned-crew branch',
    (policyName) => {
      const statement = createStatement(policyName)
      expect(statement).toContain('shift_responders sr')
      expect(statement).toContain('sr.responder_id = auth.uid()')
    },
  )

  it('does not touch insert, delete, the unrestricted function or the assigned write policies', () => {
    expect(migration).not.toContain('shifts_insert_lead_admin')
    expect(migration).not.toContain('shifts_delete_admin')
    expect(migration).not.toContain('is_shift_unrestricted_user')
    expect(migration).not.toMatch(/_write_assigned/)
    expect(migration).not.toMatch(/shifts_update_assigned/)
  })
})

describe('super admin shift access deploy workflow', () => {
  it('lists the migration under paths', () => {
    const pathsBlock = workflow.slice(workflow.indexOf('paths:'), workflow.indexOf('jobs:'))
    expect(pathsBlock).toContain(`supabase/migrations/${MIGRATION_NAME}`)
  })

  it('applies the migration in a step after "Apply empty shift-event delete"', () => {
    const emptyDeleteStep = workflow.indexOf('- name: Apply empty shift-event delete')
    const newStep = workflow.indexOf('- name: Apply super admin shift access')
    expect(emptyDeleteStep).toBeGreaterThanOrEqual(0)
    expect(newStep).toBeGreaterThan(emptyDeleteStep)
    const stepBody = workflow.slice(newStep, workflow.indexOf('- name: Deploy functions'))
    expect(stepBody).toContain('supabase db query --linked --project-ref rtvizpsfvtjowbimugns')
    expect(stepBody).toContain(`supabase/migrations/${MIGRATION_NAME}`)
  })
})
