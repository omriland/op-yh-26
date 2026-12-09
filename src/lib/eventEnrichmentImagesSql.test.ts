import { readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const here = dirname(fileURLToPath(import.meta.url))
const migrationsDir = resolve(here, '../../supabase/migrations')
const workflowPath = resolve(here, '../../.github/workflows/deploy-edge-functions.yml')

const NEW_FILE = '20261209150000_event_enrichment_images.sql'
const OLD_FILE = '20261127122000_event_enrichments.sql'
const BUCKET = 'event-enrichment-images'

function readMigration(name: string): string {
  return readFileSync(resolve(migrationsDir, name), 'utf8')
}

function readWorkflow(): string {
  return readFileSync(workflowPath, 'utf8')
}

function stripSqlComments(sql: string): string {
  return sql.replace(/--[^\n]*/g, '')
}

function readNewMigration(): string {
  return stripSqlComments(readMigration(NEW_FILE)).toLowerCase()
}

function splitPolicies(sql: string): string[] {
  return sql.match(/create policy[\s\S]*?;/g) ?? []
}

function findPolicy(sql: string, nameFragment: string): string {
  const found = splitPolicies(sql).find((policy) => policy.includes(nameFragment))
  expect(found, `policy ${nameFragment} exists`).toBeDefined()
  return found as string
}

function functionBody(sql: string, functionName: string): string {
  const createStatement = new RegExp(`create (or replace )?function public\\.${functionName}\\b`)
  const start = sql.search(createStatement)
  expect(start, `create function ${functionName} exists`).toBeGreaterThanOrEqual(0)
  const end = sql.indexOf('$$;', start)
  return sql.slice(start, end === -1 ? undefined : end)
}

function splitStatements(sql: string): string[] {
  return sql.split(';').map((statement) => statement.trim())
}

// The create table statement plus every "add constraint" and "alter column" on the images table.
function imagesTableRules(sql: string): string {
  const createTable = /create table if not exists public\.event_enrichment_images[^;]*;/.exec(sql)?.[0]
  expect(createTable, 'create table statement exists').toBeDefined()
  const addedConstraints =
    sql.match(/alter table public\.event_enrichment_images\s+add constraint[^;]*;/g) ?? []
  const alteredColumns =
    sql.match(/alter table public\.event_enrichment_images\s+alter column[^;]*;/g) ?? []
  return [createTable, ...addedConstraints, ...alteredColumns].join('\n')
}

function usingClause(policy: string): string {
  return /\susing\s*\(([\s\S]*?)(?=with check|;)/.exec(policy)?.[1] ?? ''
}

function withCheckClause(policy: string): string {
  return /with check\s*\(([\s\S]*?)(?=\susing\s*\(|;)/.exec(policy)?.[1] ?? ''
}

function lastListEnrichmentsDefinition(): string {
  const marker = /create (or replace )?function public\.list_event_enrichments/g
  let last = ''
  for (const name of readdirSync(migrationsDir).filter((n) => n.endsWith('.sql')).sort()) {
    const sql = stripSqlComments(readMigration(name)).toLowerCase()
    const hits = [...sql.matchAll(marker)]
    if (hits.length === 0) continue
    const start = hits[hits.length - 1].index as number
    last = sql.slice(start, sql.indexOf('$$;', start))
  }
  return last
}

// Workflow steps: each starts at "      - name:" and runs to the next one.
function workflowSteps(): { name: string; text: string }[] {
  const jobsText = readWorkflow().split(/^jobs:/m)[1] ?? ''
  const parts = jobsText.split(/^(?= {6}- (?:name|uses):)/m).slice(1)
  return parts.map((text) => ({
    name: /name:\s*(.+)/.exec(text)?.[1].trim() ?? '',
    text,
  }))
}

function stepsApplying(fileName: string) {
  return workflowSteps().filter((step) => step.text.includes(fileName))
}

describe('event_enrichment_images migration: table', () => {
  const sql = readNewMigration()

  it('is wrapped in one transaction', () => {
    const trimmed = sql.trim()
    expect(trimmed.startsWith('begin;')).toBe(true)
    expect(trimmed.endsWith('commit;')).toBe(true)
  })

  it('creates the table with row level security and a cascade from the parent', () => {
    expect(sql).toMatch(/create table if not exists public\.event_enrichment_images/)
    expect(sql).toMatch(
      /alter table public\.event_enrichment_images\s+enable row level security/,
    )
    expect(imagesTableRules(sql)).toMatch(
      /enrichment_id[^,]*references public\.event_enrichments\s*\(id\)\s+on delete cascade/,
    )
  })

  it('caps images at five with a position range and a unique position per enrichment', () => {
    const rules = imagesTableRules(sql)
    expect(rules).toMatch(/check\s*\(\s*position\s+between\s+0\s+and\s+4\s*\)/)
    expect(rules).not.toMatch(/position\s+between\s+0\s+and\s+5/)
    expect(rules).toMatch(/unique\s*\(\s*enrichment_id\s*,\s*position\s*\)/)
  })

  it('does not let a missing position bypass the cap', () => {
    expect(imagesTableRules(sql)).toMatch(
      /\bposition\s+(\w+\s+)?not null|alter column position set not null/,
    )
  })

  it('limits type to jpeg and size to 1.5 MB', () => {
    const rules = imagesTableRules(sql)
    expect(rules).toMatch(/mime_type\s*=\s*'image\/jpeg'/)
    expect(rules).toMatch(/byte_size\s+between\s+1\s+and\s+1572864/)
  })

  it('gives clients read access only', () => {
    expect(sql).toMatch(
      /revoke all[^;]*on\s+(table\s+)?public\.event_enrichment_images\s+from\s+public\s*,\s*anon\s*,\s*authenticated/,
    )
    expect(sql).not.toMatch(
      /grant\s+[^;]*\b(insert|update|delete|all)\b[^;]*\bon\s+(table\s+)?public\.event_enrichment_images\b/,
    )
    const grantsToAuthenticated = splitStatements(sql).filter(
      (statement) =>
        /^grant\b/.test(statement) &&
        /\bon\s+(table\s+)?public\.event_enrichment_images\b/.test(statement) &&
        /\bto\b[^;]*\bauthenticated\b/.test(statement),
    )
    const privilegeLists = grantsToAuthenticated.map((statement) => /^grant\s+([\s\S]*?)\s+on\b/.exec(statement)?.[1] ?? '')
    expect(privilegeLists.some((list) => /\bselect\b/.test(list))).toBe(true)
  })

  it('shows image rows to the same audience as the text', () => {
    const policy = splitPolicies(sql).find((p) => p.includes('on public.event_enrichment_images'))
    expect(policy).toBeDefined()
    expect(policy).toMatch(/for select\s+to authenticated\s+using\s*\(/)
    expect(policy).toMatch(/exists\s*\(/)
    expect(policy).toContain('public.event_enrichments')
    expect(policy).toMatch(
      /\b\w*\.?id\s*=\s*(\w+\.)?enrichment_id\b|\benrichment_id\s*=\s*\w+\.id\b/,
    )
    expect(policy).toMatch(/can_see_event_enrichments\(\s*\w+\.event_id\s*\)/)
  })
})

describe('event_enrichment_images migration: bucket and storage policies', () => {
  const sql = readNewMigration()

  it('creates a private jpeg-only bucket with a 1.5 MB limit that stays private on re-run', () => {
    expect(sql).toMatch(
      new RegExp(
        `\\(\\s*'${BUCKET}'\\s*,\\s*'${BUCKET}'\\s*,\\s*false\\s*,\\s*1572864\\s*,\\s*array\\s*\\[\\s*'image/jpeg'\\s*\\]\\s*(::text\\[\\])?\\s*\\)`,
      ),
    )
    expect(sql).toMatch(/on conflict\s*\(id\)\s*do update set[^;]*public\s*=\s*excluded\.public/)
    expect(sql).not.toMatch(/public\s*=\s*true/)
  })

  it('lets the audience upload only <eventId>/<uuid>.jpg into the bucket', () => {
    const policy = findPolicy(sql, 'event_enrichment_images_storage_insert')
    expect(policy).toMatch(/for insert/)
    expect(policy).toMatch(/with check/)
    expect(policy).not.toMatch(/\susing\s*\(/)
    expect(policy).toContain(`bucket_id = '${BUCKET}'`)
    const uuidPattern = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
    expect(policy).toContain(`^${uuidPattern}/${uuidPattern}\\.jpg$`)
    expect(policy).toContain('can_see_event_enrichments(public.event_media_path_event_id(name))')
  })

  it('lets the audience read files from the bucket', () => {
    const policy = findPolicy(sql, 'event_enrichment_images_storage_select')
    expect(policy).toMatch(/for select/)
    expect(policy).toMatch(/using\s*\(/)
    expect(policy).toContain(`bucket_id = '${BUCKET}'`)
    expect(policy).toContain('can_see_event_enrichments(public.event_media_path_event_id(name))')
  })

  it('lets a person delete only their own file that no image row uses', () => {
    const policy = findPolicy(sql, 'event_enrichment_images_storage_delete')
    expect(policy).toMatch(/for delete/)
    expect(policy).toMatch(/using\s*\(/)
    expect(policy).toContain(`bucket_id = '${BUCKET}'`)
    expect(policy).toContain('owner_id = auth.uid()::text')
    const storagePathMatchesName =
      /storage_path\s*=\s*(storage\.)?(objects\.)?name\b|\b(storage\.)?(objects\.)?name\s*=\s*(\w+\.)?storage_path/
    expect(policy).toMatch(/not exists\s*\([\s\S]*event_enrichment_images/)
    expect(policy).toMatch(storagePathMatchesName)
  })

  it('has a restrictive demo scope policy with both using and with check', () => {
    const policy = findPolicy(sql, 'event_enrichment_images_storage_demo_scope')
    expect(policy).toMatch(/as restrictive\s+for all/)
    for (const clause of [usingClause(policy), withCheckClause(policy)]) {
      expect(clause).toContain('is_app_review_demo_caller')
      expect(clause).toContain(`'${BUCKET}'`)
      expect(clause).toContain('bucket_id')
      expect(clause).toContain('event_media_path_event_id(name)')
      expect(clause).toContain('app_review_demo_event_ids')
      expect(clause).toMatch(
        /=\s*(\(\s*select\s+)?(public\.)?is_app_review_demo_caller|(public\.)?is_app_review_demo_caller\s*\(\s*\)\s*\)?\s*=/,
      )
      // The policy is restrictive for all buckets, so each clause must leave other buckets alone.
      const leavesOtherBucketsAlone =
        /bucket_id\s*(<>|!=)\s*'event-enrichment-images'\s+or\b/.test(clause) ||
        /case\s+bucket_id\s+when\s+'event-enrichment-images'\s+then[\s\S]*\belse\s+true\s+end/.test(clause)
      expect(leavesOtherBucketsAlone, 'clause lets other buckets through').toBe(true)
      expect(clause).not.toMatch(/\belse\s+false\b/)
      expect(clause).not.toMatch(/bucket_id\s*=\s*'event-enrichment-images'\s+and\b/)
    }
  })

  it('gives every update or all policy both using and with check', () => {
    const policies = splitPolicies(sql).filter((p) => /for (update|all)\b/.test(p))
    expect(policies.length).toBeGreaterThan(0)
    for (const policy of policies) {
      expect(policy).toMatch(/\susing\s*\(/)
      expect(policy).toMatch(/with check\s*\(/)
    }
  })
})

describe('event_enrichment_images migration: body rule', () => {
  const sql = readNewMigration()

  it('replaces the plain body check with a deferred constraint trigger', () => {
    expect(sql).toMatch(
      /alter table public\.event_enrichments\s+drop constraint if exists event_enrichments_body_not_blank/,
    )
    expect(sql).toMatch(/create constraint trigger[^;]*after insert\s+on public\.event_enrichments/)
    const trigger = /create constraint trigger[^;]*;/.exec(sql)?.[0] ?? ''
    expect(trigger).toMatch(/deferrable\s+initially deferred/)
    expect(trigger).toMatch(/for each row/)
  })

  it('checks the body or an image row in the trigger function and raises when both are missing', () => {
    const triggerFunction = sql.match(/create (or replace )?function[^;]*returns trigger[\s\S]*?\$\$;/)?.[0] ?? ''
    expect(triggerFunction).toContain('new.body')
    expect(triggerFunction).toContain('event_enrichment_images')
    expect(triggerFunction).toMatch(/\braise\b/)
    const functionName = /function\s+(public\.\w+)/.exec(triggerFunction)?.[1] ?? ''
    expect(functionName).not.toBe('')
    const trigger = /create constraint trigger[^;]*;/.exec(sql)?.[0] ?? ''
    expect(trigger).toMatch(new RegExp(`execute function\\s+${functionName.replace('.', '\\.')}\\s*\\(`))
  })
})

describe('event_enrichment_images migration: add_event_enrichment', () => {
  const sql = readNewMigration()

  it('has the agreed signature', () => {
    expect(sql).toMatch(
      /function public\.add_event_enrichment\(\s*p_event_id uuid,\s*p_body text,\s*p_image_paths text\[\]/,
    )
  })

  it('runs as security definer with a fixed search path', () => {
    const body = functionBody(sql, 'add_event_enrichment')
    expect(body).toMatch(/security definer/)
    expect(body).toMatch(/set search_path\s*=\s*public/)
  })

  it('checks sign-in, audience and demo scope', () => {
    const body = functionBody(sql, 'add_event_enrichment')
    expect(body).toMatch(/auth\.uid\(\)\s+is null/)
    expect(body).toContain('can_see_event_enrichments(p_event_id)')
    expect(body).toContain('is_app_review_demo_caller')
    expect(body).toContain('not_allowed')
  })

  it('refuses more than five images and an empty enrichment', () => {
    const body = functionBody(sql, 'add_event_enrichment')
    expect(body).toMatch(/>\s*5\b[\s\S]{0,200}too_many_images/)
    expect(body).toContain('enrichment_empty')
  })

  it('only accepts unused files the caller uploaded to the bucket', () => {
    const body = functionBody(sql, 'add_event_enrichment')
    expect(body).toContain('storage.objects')
    expect(body).toContain(`bucket_id = '${BUCKET}'`)
    expect(body).toContain('owner_id = auth.uid()::text')
    expect(body).toMatch(
      /event_media_path_event_id\([^)]*\)\s*=\s*p_event_id|name\s+like\s+p_event_id::text\s*\|\|\s*'\/%'|left\(\s*\w*\.?name[^)]*\)\s*=\s*p_event_id::text\s*\|\|\s*'\/'/,
    )
    expect(body).toMatch(
      /not exists\s*\([\s\S]*from public\.event_enrichment_images[\s\S]*storage_path\s*=/,
    )
  })

  it('writes the enrichment and its image rows', () => {
    const body = functionBody(sql, 'add_event_enrichment')
    expect(body).toMatch(/insert into public\.event_enrichments/)
    expect(body).toMatch(/insert into public\.event_enrichment_images/)
  })

  it('is callable by signed-in people only', () => {
    expect(sql).toMatch(
      /revoke (all|execute)[^;]*function public\.add_event_enrichment\(uuid, text, text\[\]\)\s+from\s+public\s*,\s*anon/,
    )
    expect(sql).toMatch(
      /grant execute[^;]*function public\.add_event_enrichment\(uuid, text, text\[\]\)\s+to\s+authenticated/,
    )
    expect(sql).not.toMatch(/grant execute[^;]*add_event_enrichment[^;]*\bto\b[^;]*\b(anon|public)\b/)
  })
})

describe('event_enrichment_images migration: list_event_enrichments', () => {
  const sql = readNewMigration()

  it('drops the old function before creating the new one, because the return type changes', () => {
    const dropAt = sql.indexOf('drop function if exists public.list_event_enrichments(uuid)')
    const createAt = sql.search(/create (or replace )?function public\.list_event_enrichments/)
    expect(dropAt).toBeGreaterThanOrEqual(0)
    expect(createAt).toBeGreaterThan(dropAt)
  })

  it('returns image_paths and keeps both access checks', () => {
    const body = functionBody(sql, 'list_event_enrichments')
    expect(body).toMatch(/image_paths\s+text\[\]/)
    expect(body).toContain('can_see_event_enrichments')
    expect(body).toContain('is_app_review_demo_caller')
    const notAllowedRaises = body.match(/raise exception 'not_allowed'/g) ?? []
    expect(notAllowedRaises.length).toBeGreaterThanOrEqual(2)
  })

  it('grants execute to signed-in people only', () => {
    expect(sql).toMatch(
      /grant execute[^;]*function public\.list_event_enrichments\(uuid\)\s+to\s+authenticated/,
    )
    expect(sql).not.toMatch(/grant execute[^;]*list_event_enrichments[^;]*\bto\b[^;]*\b(anon|public)\b/)
    expect(sql).toMatch(
      /revoke (all|execute)[^;]*function public\.list_event_enrichments\(uuid\)\s+from\s+public\s*,\s*anon/,
    )
  })

  it('is the last definition across all migrations', () => {
    expect(lastListEnrichmentsDefinition()).toContain('image_paths')
  })
})

describe('event_enrichment_images migration: safe to replay', () => {
  const sql = readNewMigration()

  it('drops every policy before creating it', () => {
    const policyNames = [...sql.matchAll(/create policy\s+(\w+)/g)].map((m) => m[1])
    expect(policyNames.length).toBeGreaterThan(0)
    for (const name of policyNames) {
      const dropAt = sql.search(new RegExp(`drop policy if exists\\s+${name}\\b`))
      const createAt = sql.search(new RegExp(`create policy\\s+${name}\\b`))
      expect(dropAt, `drop before create for ${name}`).toBeGreaterThanOrEqual(0)
      expect(dropAt, `drop before create for ${name}`).toBeLessThan(createAt)
    }
  })

  it('drops the constraint trigger before creating it', () => {
    const triggerName = /create constraint trigger\s+(\w+)/.exec(sql)?.[1] ?? ''
    expect(triggerName).not.toBe('')
    const dropAt = sql.search(new RegExp(`drop trigger if exists\\s+${triggerName}\\b`))
    const createAt = sql.search(/create constraint trigger/)
    expect(dropAt).toBeGreaterThanOrEqual(0)
    expect(dropAt).toBeLessThan(createAt)
  })

  it('creates every function with or replace, or drops it first', () => {
    for (const match of sql.matchAll(/create (or replace )?function\s+(public\.\w+)/g)) {
      if (match[1]) continue
      const dropAt = sql.search(new RegExp(`drop function if exists\\s+${match[2].replace('.', '\\.')}\\b`))
      expect(dropAt, `${match[2]} needs or replace or an earlier drop`).toBeGreaterThanOrEqual(0)
      expect(dropAt).toBeLessThan(match.index as number)
    }
  })

  it('drops every added constraint before adding it', () => {
    for (const match of sql.matchAll(/add constraint\s+(\w+)/g)) {
      const dropAt = sql.search(new RegExp(`drop constraint if exists\\s+${match[1]}\\b`))
      expect(dropAt, `${match[1]} needs an earlier drop`).toBeGreaterThanOrEqual(0)
      expect(dropAt).toBeLessThan(match.index as number)
    }
  })

  it('creates every index with if not exists', () => {
    const statements = sql.match(/create\s+(unique\s+)?index\b[^;]*/g) ?? []
    for (const statement of statements) {
      expect(statement).toMatch(/index\s+if not exists/)
    }
  })
})

describe('deploy workflow for enrichment images', () => {
  it('lists the new migration in the push paths', () => {
    const header = readWorkflow().split(/^jobs:/m)[0]
    expect(header).toContain(`supabase/migrations/${NEW_FILE}`)
  })

  it('applies the new file in exactly one step that runs even after an earlier failure', () => {
    const steps = stepsApplying(`-f supabase/migrations/${NEW_FILE}`)
    expect(steps).toHaveLength(1)
    expect(steps[0].text).toMatch(/if:.*!cancelled\(\)/)
  })

  it('runs that step after every replay and before the functions deploy', () => {
    const steps = workflowSteps()
    const indexOf = (predicate: (s: { name: string; text: string }) => boolean) =>
      steps.findIndex(predicate)
    const applyAt = indexOf((s) => s.text.includes(`-f supabase/migrations/${NEW_FILE}`))
    const idempotentAt = indexOf((s) => s.name === 'Apply idempotent migrations')
    const liveShiftsAt = indexOf((s) => s.name === 'Reapply live shifts migration')
    const deployAt = indexOf((s) => s.name === 'Deploy functions')
    expect(applyAt).toBeGreaterThan(idempotentAt)
    expect(applyAt).toBeGreaterThan(liveShiftsAt)
    expect(applyAt).toBeLessThan(deployAt)
    expect(idempotentAt).toBeGreaterThanOrEqual(0)
    expect(liveShiftsAt).toBeGreaterThanOrEqual(0)
  })

  it('no longer replays the old enrichments file, which would fail on the changed return type', () => {
    const jobsText = readWorkflow().split(/^jobs:/m)[1] ?? ''
    const codeLines = jobsText.split('\n').filter((line) => !line.trim().startsWith('#'))
    expect(codeLines.join('\n')).not.toContain(OLD_FILE)
  })

  it('does not apply any other file that defines enrichment objects', () => {
    const jobsText = readWorkflow().split(/^jobs:/m)[1] ?? ''
    const appliedFiles = new Set(
      [...jobsText.matchAll(/supabase\/migrations\/(\d+_[\w]+\.sql)/g)].map((m) => m[1]),
    )
    for (const file of appliedFiles) {
      if (file === NEW_FILE) continue
      expect(readMigration(file), file).not.toContain('event_enrichment')
    }
  })
})
