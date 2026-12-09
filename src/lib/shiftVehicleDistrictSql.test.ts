import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const repoRoot = resolve(import.meta.dirname, '../..')
const sql = readFileSync(
  resolve(repoRoot, 'supabase/migrations/20261209140000_events_district_from_shift_vehicle.sql'),
  'utf8',
)

function functionBody(name: string): string {
  const start = sql.indexOf(`function ${name}`)
  expect(start, `function ${name} is defined`).toBeGreaterThan(-1)
  const end = sql.indexOf('$$;', start)
  expect(end, `function ${name} ends with $$;`).toBeGreaterThan(-1)
  return sql.slice(start, end + '$$;'.length)
}

describe('shift event district from patrol car migration', () => {
  it('maps the two patrol cars to the right districts and never maps private cars', () => {
    expect(sql).toContain("when 'patrol_north' then 'צפון'")
    expect(sql).toContain("when 'patrol_center' then 'תל אביב'")
    expect(sql).not.toContain("'מרכז'")
    expect(sql).not.toContain("'personal'")
  })

  it('looks the district up by name and keeps the helper off the API', () => {
    expect(sql).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)
    const helper = functionBody('public.shift_vehicle_district_id')
    expect(helper).toContain('returns uuid')
    expect(helper).toContain('p_vehicle public.shift_vehicle_type')
    expect(helper).toMatch(/from public\.districts[\s\S]*where d\.name =/)
    expect(sql).toContain(
      'revoke all on function public.shift_vehicle_district_id(public.shift_vehicle_type) from public, anon, authenticated',
    )
  })

  it('runs before every insert and before updates that set the shift or the district', () => {
    expect(sql).toContain(
      'drop trigger if exists events_set_district_from_shift_vehicle on public.events',
    )
    const createStart = sql.indexOf('create trigger events_set_district_from_shift_vehicle')
    expect(createStart).toBeGreaterThan(-1)
    const create = sql.slice(createStart)
    const createHead = create.slice(0, create.indexOf(';'))
    expect(createHead).toContain('before insert or update of shift_id, district_id on public.events')
    expect(createHead).toContain('for each row')
  })

  it('leaves the district alone when there is no shift or no matching district', () => {
    const body = functionBody('public.events_set_district_from_shift_vehicle')
    expect(body).toMatch(/if new\.shift_id is null then\s+return new;/)
    expect(body).toContain('if v_district_id is not null then')
    expect(body).toMatch(/if v_district_id is not null then\s+new\.district_id := v_district_id;/)
    expect(body.split('new.district_id :=').length - 1).toBe(1)
    expect(body).toContain('security definer')
    expect(body).toContain('set search_path = public')
  })

  it('re-applies the district when a shift changes its car, without adding a secondary lead', () => {
    expect(sql).toContain('create trigger shifts_reapply_event_district')
    const create = sql.slice(sql.indexOf('create trigger shifts_reapply_event_district'))
    const createHead = create.slice(0, create.indexOf(';'))
    expect(createHead).toContain('after update of vehicle_type on public.shifts')
    expect(createHead).toContain('when (old.vehicle_type is distinct from new.vehicle_type)')

    const body = functionBody('public.shifts_reapply_event_district')
    expect(body).toContain('security definer')
    expect(body).toContain('set search_path = public')
    const setSkip = body.indexOf("set_config('yahpaz.skip_auto_secondary', '1', true)")
    const update = body.indexOf('update public.events')
    const restore = body.lastIndexOf("set_config('yahpaz.skip_auto_secondary'")
    const savedRead = body.match(
      /(\w+)\s*:=\s*current_setting\('yahpaz\.skip_auto_secondary',\s*true\)/,
    )
    expect(savedRead, 'saved value is read into a variable').not.toBeNull()
    expect(savedRead!.index!).toBeLessThan(setSkip)
    const savedVariable = savedRead![1]
    const restoreCall = body.slice(restore, body.indexOf(')', restore) + 1)
    expect(restoreCall).toMatch(
      new RegExp(`set_config\\('yahpaz\\.skip_auto_secondary',\\s*${savedVariable}\\s*,\\s*true\\)`),
    )
    expect(setSkip).toBeGreaterThan(-1)
    expect(update).toBeGreaterThan(setSkip)
    expect(restore).toBeGreaterThan(update)
    expect(body).toMatch(/where shift_id = new\.id/)
    const updateStatement = body.slice(update, body.indexOf(';', update))
    expect(updateStatement).toMatch(/update public\.events\s+set\s+[^;]*\bdistrict_id\s*=/)
  })

  it('backfills only patrol-car shift events and changes nothing on a re-run', () => {
    const lastUpdate = sql.lastIndexOf('update public.events e')
    expect(lastUpdate).toBeGreaterThan(-1)
    const backfill = sql.slice(lastUpdate, sql.indexOf(';', lastUpdate))
    const helperCall = 'public\\.shift_vehicle_district_id\\(s\\.vehicle_type\\)'
    expect(backfill).toMatch(new RegExp(`set\\s+district_id\\s*=\\s*${helperCall}`))
    expect(backfill).toMatch(new RegExp(`e\\.district_id is distinct from\\s+${helperCall}`))
    expect(backfill).toMatch(new RegExp(`${helperCall}\\s+is not null`))
    expect(backfill).toContain('from public.shifts s')
    expect(backfill).toContain('where e.shift_id = s.id')
    expect(backfill).toMatch(/s\.vehicle_type in \('patrol_north', 'patrol_center'\)/)
    expect(backfill).toContain('e.district_id is distinct from')
    const functionStarts = [...sql.matchAll(/create or replace function/g)].map((m) => m.index!)
    const lastFunctionEnd = sql.lastIndexOf('$$;')
    expect(lastUpdate).toBeGreaterThan(Math.max(...functionStarts))
    expect(lastUpdate).toBeGreaterThan(lastFunctionEnd)
  })

  it('does not redefine the replayed shift functions or switch off audit or RLS', () => {
    expect(sql).not.toContain('function public.sync_shift_born_events')
    expect(sql).not.toContain('function public.save_shift_born_event_fill')
    expect(sql).not.toMatch(/disable trigger/i)
    expect(sql).not.toMatch(/disable row level security/i)
  })
})
