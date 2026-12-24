import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from } = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('./supabase', () => ({ supabase: { from } }))

import { COCKPIT_WINDOW_MS } from './cockpit'
import {
  MISSING_KM_ALERT_THRESHOLD,
  MISSING_KM_POPUP_DISMISS_KEY,
  canSeeMissingKmAlert,
  fetchEventIdsMissingLeadKm,
  missingKmAlertMessage,
  missingKmListMessage,
  readMissingKmPopupDismissed,
  shouldShowMissingKmAlert,
  writeMissingKmPopupDismissed,
} from './missingKmAlert'

const LEAD = 'lead-1'
const OTHER_LEAD = 'lead-2'
const HOUR = 60 * 60 * 1000

type SampleResponder = { total_km: number | null; vehicles: { archived: boolean }[] }
type SampleEvent = {
  id: string
  shift_lead_id: string
  secondaryLeadIds: string[]
  origin: 'manual' | 'shift'
  created_at: string
  responders: SampleResponder[]
}

const ACTIVE_CAR = [{ archived: false }]
const owing: SampleResponder = { total_km: null, vehicles: ACTIVE_CAR }

function sampleEvent(id: string, changes: Partial<SampleEvent> = {}): SampleEvent {
  return {
    id,
    shift_lead_id: LEAD,
    secondaryLeadIds: [],
    origin: 'manual',
    created_at: new Date(Date.now() - 24 * HOUR).toISOString(),
    responders: [owing],
    ...changes,
  }
}

/**
 * Answers the way PostgREST does: every filter on the event must pass, a filter on an
 * `!inner` embed drops the joined rows that fail it, and an event with no joined row left
 * is not returned. An unknown filter throws, so a new one cannot pass unnoticed.
 */
function answerFrom(sample: SampleEvent[]) {
  from.mockImplementation((table: string) => {
    expect(table).toBe('events')
    let rows = sample.map((event) => ({ ...event }))
    let selected = ''
    const keep = (test: (event: SampleEvent) => boolean) => {
      rows = rows.filter(test)
      return query
    }
    const unknown = (filter: string): never => {
      throw new Error(`unexpected filter: ${filter}`)
    }
    const query = {
      select(columns: string) {
        selected = columns
        return query
      },
      eq(column: string, value: string) {
        if (column === 'shift_lead_id') return keep((event) => event.shift_lead_id === value)
        if (column === 'sl.user_id') {
          expect(selected).toContain('sl:event_secondary_leads!inner')
          return keep((event) => event.secondaryLeadIds.includes(value))
        }
        return unknown(`eq ${column}`)
      },
      neq(column: string, value: string) {
        return column === 'origin' ? keep((event) => event.origin !== value) : unknown(`neq ${column}`)
      },
      lt(column: string, value: string) {
        return column === 'created_at'
          ? keep((event) => Date.parse(event.created_at) < Date.parse(value))
          : unknown(`lt ${column}`)
      },
      is(column: string, value: null) {
        if (column !== 'responders.total_km') return unknown(`is ${column}`)
        expect(selected).toContain('responders:event_responders!inner')
        rows = rows.map((event) => ({
          ...event,
          responders: event.responders.filter((row) => row.total_km === value),
        }))
        return keep((event) => event.responders.length > 0)
      },
      then(resolve: (result: unknown) => unknown) {
        const data = rows.map((event) => ({
          id: event.id,
          responders: event.responders.map((row) => ({
            total_km: row.total_km,
            // Unasked-for columns come back undefined, which would turn the vehicle rule off.
            profile: selected.includes('vehicles(archived)') ? { vehicles: row.vehicles } : {},
          })),
        }))
        return Promise.resolve({ data, error: null }).then(resolve)
      },
    }
    return query
  })
}

/** The first read works and the second fails, or the other way round. */
function answerWithOneFailure(failingRead: 1 | 2) {
  let reads = 0
  from.mockImplementation(() => {
    reads += 1
    const failed = reads === failingRead
    const query: Record<string, unknown> = {
      then: (resolve: (result: unknown) => unknown) =>
        Promise.resolve(
          failed ? { data: null, error: { message: 'offline' } } : { data: [], error: null },
        ).then(resolve),
    }
    for (const name of ['select', 'eq', 'neq', 'lt', 'is']) query[name] = () => query
    return query
  })
}

describe('fetchEventIdsMissingLeadKm', () => {
  beforeEach(() => {
    from.mockReset()
  })

  it('finds events the viewer leads as main or secondary lead, each once', async () => {
    answerFrom([
      sampleEvent('main'),
      sampleEvent('secondary', { shift_lead_id: OTHER_LEAD, secondaryLeadIds: [LEAD] }),
      sampleEvent('both', { secondaryLeadIds: [LEAD] }),
      sampleEvent('someone-else', { shift_lead_id: OTHER_LEAD }),
    ])
    const ids = await fetchEventIdsMissingLeadKm(LEAD)
    expect([...(ids ?? [])].sort()).toEqual(['both', 'main', 'secondary'])
  })

  it('never lists a shift event, whoever leads it', async () => {
    answerFrom([
      sampleEvent('shift-main', { origin: 'shift' }),
      sampleEvent('shift-secondary', {
        origin: 'shift',
        shift_lead_id: OTHER_LEAD,
        secondaryLeadIds: [LEAD],
      }),
    ])
    expect(await fetchEventIdsMissingLeadKm(LEAD)).toEqual([])
  })

  it('leaves out events that are still on the cockpit', async () => {
    const createdAgo = (ms: number) => new Date(Date.now() - ms).toISOString()
    answerFrom([
      sampleEvent('still-open', { created_at: createdAgo(COCKPIT_WINDOW_MS - 60_000) }),
      sampleEvent('off-cockpit', { created_at: createdAgo(COCKPIT_WINDOW_MS + 60_000) }),
    ])
    expect(await fetchEventIdsMissingLeadKm(LEAD)).toEqual(['off-cockpit'])
  })

  it('counts 0 as filled, and one open row among filled ones as missing', async () => {
    const filled: SampleResponder = { total_km: 12, vehicles: ACTIVE_CAR }
    answerFrom([
      sampleEvent('zero', { responders: [{ total_km: 0, vehicles: ACTIVE_CAR }] }),
      sampleEvent('partly', { responders: [filled, owing] }),
      sampleEvent('nobody', { responders: [] }),
    ])
    expect(await fetchEventIdsMissingLeadKm(LEAD)).toEqual(['partly'])
  })

  it('does not ask for the KM of a volunteer without an active vehicle', async () => {
    const noCar: SampleResponder = { total_km: null, vehicles: [] }
    const archivedCar: SampleResponder = { total_km: null, vehicles: [{ archived: true }] }
    answerFrom([
      sampleEvent('no-car', { responders: [noCar] }),
      sampleEvent('archived-car', { responders: [archivedCar] }),
      sampleEvent('one-of-them-drives', { responders: [noCar, owing] }),
    ])
    expect(await fetchEventIdsMissingLeadKm(LEAD)).toEqual(['one-of-them-drives'])
  })

  it.each([1, 2] as const)('answers unknown, not none, when read %i fails', async (failingRead) => {
    answerWithOneFailure(failingRead)
    expect(await fetchEventIdsMissingLeadKm(LEAD)).toBeNull()
  })
})

describe('missingKmAlert', () => {

  it('requires at least two events', () => {
    expect(MISSING_KM_ALERT_THRESHOLD).toBe(2)
    expect(shouldShowMissingKmAlert(0)).toBe(false)
    expect(shouldShowMissingKmAlert(1)).toBe(false)
    expect(shouldShowMissingKmAlert(2)).toBe(true)
    expect(shouldShowMissingKmAlert(5)).toBe(true)
  })

  it('builds the Hebrew message with the count', () => {
    expect(missingKmAlertMessage(3)).toBe(
      'לתשומת ליבך, לא הזנת ק״מ ב-3 אירועים. יש לעשות זאת בהקדם',
    )
  })

  it('names how many events the short list shows', () => {
    expect(missingKmListMessage(3)).toBe('מוצגים 3 אירועים שחסר בהם ק״מ, מכל התאריכים.')
    expect(missingKmListMessage(1)).toBe('מוצג אירוע אחד שחסר בו ק״מ, מכל התאריכים.')
    expect(missingKmListMessage(0)).toBe('אין אירועים שחסר בהם ק״מ')
  })

  it('is for shift_lead and admin only', () => {
    expect(canSeeMissingKmAlert(['responder'])).toBe(false)
    expect(canSeeMissingKmAlert(['shift_lead'])).toBe(true)
    expect(canSeeMissingKmAlert(['admin'])).toBe(true)
    expect(canSeeMissingKmAlert(['super_admin'])).toBe(true)
    expect(canSeeMissingKmAlert(['admin', 'shift_lead'])).toBe(true)
  })

  it('scopes the RPC to the event lead, not every visible event', () => {
    const sql = readFileSync(
      resolve(
        dirname(fileURLToPath(import.meta.url)),
        '../../supabase/migrations/20260913080000_count_events_missing_lead_km_for_event_lead.sql',
      ),
      'utf8',
    )
    expect(sql).toContain('e.shift_lead_id = auth.uid()')
    expect(sql).toContain('event_secondary_leads')
    expect(sql).toContain('er.total_km is null')
    // A ללא-רכב volunteer must not be counted as a missing KM.
    expect(sql).toContain('not v.archived')
  })

  it('does not count events that are still on the cockpit', () => {
    const hours = COCKPIT_WINDOW_MS / (60 * 60 * 1000)
    expect(hours).toBe(5)
    const sql = readFileSync(
      resolve(
        dirname(fileURLToPath(import.meta.url)),
        '../../supabase/migrations/20261015100000_count_events_missing_lead_km_skip_cockpit.sql',
      ),
      'utf8',
    )
    expect(sql).toContain(`e.created_at < now() - interval '${hours} hours'`)
    expect(sql).toContain('e.shift_lead_id = auth.uid()')
    expect(sql).toContain('event_secondary_leads')
    expect(sql).toContain('er.total_km is null')
    expect(sql).toContain('not v.archived')
  })

  it('keeps the done-gate trigger in step with the client on ללא-רכב volunteers', () => {
    // Without this the client derives `done` and the DB trigger rejects the
    // save, turning a stuck event into a failing one.
    const sql = readFileSync(
      resolve(
        dirname(fileURLToPath(import.meta.url)),
        '../../supabase/migrations/20260913090000_lead_km_not_required_without_vehicle.sql',
      ),
      'utf8',
    )
    expect(sql).toContain('function public.event_missing_lead_km')
    expect(sql).toContain('not v.archived')
    // Both the derivation and the guard must use the same predicate.
    expect(sql).toContain('not public.event_missing_lead_km(p_event_id)')
    expect(sql).toContain('if public.event_missing_lead_km(new.id) then')
  })

  it('persists popup dismiss in sessionStorage', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value)
      },
    }
    expect(readMissingKmPopupDismissed(storage)).toBe(false)
    writeMissingKmPopupDismissed(storage)
    expect(store.get(MISSING_KM_POPUP_DISMISS_KEY)).toBe('1')
    expect(readMissingKmPopupDismissed(storage)).toBe(true)
  })
})
