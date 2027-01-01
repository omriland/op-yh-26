import { beforeEach, describe, expect, it, vi } from 'vitest'

const sb = vi.hoisted(() => ({ invoke: vi.fn(), rpc: vi.fn(), inFn: vi.fn(), select: vi.fn() }))
vi.mock('./supabase', () => ({
  supabase: {
    functions: { invoke: sb.invoke },
    rpc: sb.rpc,
    from: () => ({ select: (s: string) => { sb.select(s); return { in: sb.inFn } } }),
  },
}))
vi.mock('./responderFreezeSchema', async (orig) => {
  const actual = await orig<typeof import('./responderFreezeSchema')>()
  return { ...actual, withResponderFreeze: async (s: string) => s.split(actual.RESPONDER_FREEZE_FIELDS).join('frozen_over_60km,') }
})

const directory = vi.hoisted(() => ({ searchContacts: vi.fn() }))
vi.mock('./search/contactDirectory', () => directory)

import { interpretQuery as interpretWith, reportChipRemoved, reportCounts, resolvePeople, runSearch as runWith, suggest, suggestArchive } from './smartSearchApi'
import type { SmartSearchFilter } from '../../supabase/functions/_shared/smartSearchFilter'
import { directFilter } from './smartSearch'

const vocab = { eventTypes: ['תאונה'], districts: ['צפון'], vehicleKinds: [] }
const interpretQuery = (q: string, role: 'admin' | 'lead' | 'responder' = 'admin') =>
  interpretWith(q, { role, vocab, today: '2026-11-08' })
const runSearch = (f: SmartSearchFilter, limit: number, role: 'admin' | 'lead' | 'responder' = 'admin') =>
  runWith(f, limit, { role })

const httpError = (status: number, body: unknown) => ({
  data: null,
  error: { context: { status, json: async () => body } },
})

beforeEach(() => {
  sb.invoke.mockReset()
  sb.rpc.mockReset()
  sb.inFn.mockReset()
  sb.select.mockReset()
  directory.searchContacts.mockReset().mockResolvedValue([])
  sb.rpc.mockResolvedValue({ data: 'log-1', error: null })
})

describe('interpretQuery', () => {
  it('handles a plate-like query locally and logs the direct lane', async () => {
    const r = await interpretQuery('12-345-67')
    expect(sb.invoke).not.toHaveBeenCalled()
    expect(r).toMatchObject({ filter: directFilter('12-345-67'), lane: 'direct' })
    expect(await r.logId).toBe('log-1')
    expect(sb.rpc).toHaveBeenCalledWith('app_search_log', expect.objectContaining({ p_lane: 'direct', p_query: '12-345-67' }))
  })

  it('a log failure gives logId null, not an error', async () => {
    sb.rpc.mockRejectedValue(new Error('boom'))
    const r = await interpretQuery('123')
    expect(await r.logId).toBeNull()
    expect(r.lane).toBe('direct')
  })

  it('blank query invokes nothing', async () => {
    const r = await interpretQuery('  ״. ')
    expect(sb.invoke).not.toHaveBeenCalled()
    expect(sb.rpc).not.toHaveBeenCalled()
    expect(r.lane).toBe('direct')
    expect(await r.logId).toBeNull()
  })

  it('returns the direct lane without waiting for the log write', async () => {
    let finishLog: (v: { data: string; error: null }) => void = () => {}
    sb.rpc.mockReturnValue(new Promise((resolve) => { finishLog = resolve }))
    const r = await interpretQuery('4471')
    expect(r.lane).toBe('direct')
    expect(sb.rpc).toHaveBeenCalledWith('app_search_log', expect.objectContaining({ p_lane: 'direct' }))
    finishLog({ data: 'late-log', error: null })
    expect(await r.logId).toBe('late-log')
  })

  it('returns the fallback lane without waiting for the log write', async () => {
    sb.invoke.mockResolvedValue(httpError(503, { error: 'not_configured' }))
    let finishLog: (v: { data: string; error: null }) => void = () => {}
    sb.rpc.mockReturnValue(new Promise((resolve) => { finishLog = resolve }))
    const r = await interpretQuery('סוזוקי')
    expect(r.lane).toBe('fallback')
    finishLog({ data: 'late-log', error: null })
    expect(await r.logId).toBe('late-log')
  })

  it('uses the AI lane and its logId', async () => {
    const filter = { intent: 'find', entity: 'events', source: 'new', road: '90' }
    sb.invoke.mockResolvedValue({ data: { filter, logId: 'ai-1' }, error: null })
    const r = await interpretQuery('תקלות בכביש 90')
    expect(sb.invoke).toHaveBeenCalledWith('smart-search', { body: { q: 'תקלות בכביש 90' }, timeout: 8500 })
    expect(r).toMatchObject({ filter, lane: 'ai' })
    expect(await r.logId).toBe('ai-1')
  })

  it('a client deadline abort falls back like any other failure', async () => {
    const abort = Object.assign(new Error('Failed to send a request to the Edge Function'), {
      name: 'FunctionsFetchError',
      context: new DOMException('The operation was aborted.', 'AbortError'),
    })
    sb.invoke.mockResolvedValue({ data: null, error: abort })
    const r = await interpretQuery('סוזוקי')
    expect(r).toMatchObject({ filter: directFilter('סוזוקי'), lane: 'fallback' })
    expect(await r.logId).toBe('log-1')
  })

  it('503 falls back to the direct filter and logs the fallback lane', async () => {
    sb.invoke.mockResolvedValue(httpError(503, { error: 'not_configured' }))
    const r = await interpretQuery('סוזוקי')
    expect(r).toMatchObject({ filter: directFilter('סוזוקי'), lane: 'fallback' })
    expect(await r.logId).toBe('log-1')
    expect(sb.rpc).toHaveBeenCalledWith('app_search_log', expect.objectContaining({ p_lane: 'fallback' }))
  })

  it('reuses the logId the function wrote for its own failure, with the reason', async () => {
    sb.invoke.mockResolvedValue(httpError(502, { error: 'refusal', logId: 'fn-log' }))
    const r = await interpretQuery('סוזוקי')
    expect(r).toMatchObject({ lane: 'fallback', reason: 'refusal' })
    expect(await r.logId).toBe('fn-log')
    expect(sb.rpc).not.toHaveBeenCalled()
  })

  it('logs a fallback the function never saw with reason network', async () => {
    sb.invoke.mockResolvedValue({ data: null, error: new Error('offline') })
    const r = await interpretQuery('סוזוקי')
    expect(r.reason).toBe('network')
    await r.logId
    expect(sb.rpc).toHaveBeenCalledWith('app_search_log', expect.objectContaining({ p_lane: 'fallback', p_reason: 'network' }))
  })

  it('answers from the rules lane without the model when every word is known', async () => {
    const r = await interpretQuery('תאונה בצפון אתמול')
    expect(sb.invoke).not.toHaveBeenCalled()
    expect(r).toMatchObject({
      lane: 'rules',
      filter: { event_type: 'תאונה', district: 'צפון', date_from: '2026-11-07', date_to: '2026-11-07' },
    })
    await r.logId
    expect(sb.rpc).toHaveBeenCalledWith('app_search_log', expect.objectContaining({ p_lane: 'rules' }))
  })

  it('asks the model for every role when words are left over', async () => {
    sb.invoke.mockResolvedValue({ data: { filter: { intent: 'find', entity: 'both', source: 'both' }, logId: 'x' }, error: null })
    await interpretQuery('האירועים של יוסי בצפון', 'responder')
    expect(sb.invoke).toHaveBeenCalledTimes(1)
  })

  it('network error falls back', async () => {
    sb.invoke.mockResolvedValue({ data: null, error: new Error('network') })
    expect((await interpretQuery('סוזוקי')).lane).toBe('fallback')
  })

  it('400 query_too_long maps to error', async () => {
    sb.invoke.mockResolvedValue(httpError(400, { error: 'query_too_long' }))
    const r = await interpretQuery('א')
    expect(r.error).toBe('query_too_long')
  })

  it('rejects an over-long query without calling the function', async () => {
    const r = await interpretQuery('א'.repeat(301))
    expect(sb.invoke).not.toHaveBeenCalled()
    expect(r.error).toBe('query_too_long')
  })
})

describe('runSearch', () => {
  it('runs once per variant on a text-only filter and merges without duplicates', async () => {
    sb.rpc.mockImplementation(async (name: string, args: { p_filter: { text: string } }) => {
      if (name === 'app_search') {
        return args.p_filter.text === 'xuzuei'
          ? { data: { events: [{ id: 'a', found_by: 'א' }, { id: 'b', found_by: 'ב' }], people: [] }, error: null }
          : { data: { events: [{ id: 'b', found_by: 'ב2' }, { id: 'c', found_by: 'ג' }], people: [] }, error: null }
      }
      return { data: { rows: [] }, error: null }
    })
    sb.inFn.mockImplementation(async (_c: string, ids: string[]) => ({
      data: [...ids].reverse().map((id) => ({ id })),
      error: null,
    }))
    const r = await runSearch({ ...directFilter('xuzuei'), source: 'both' }, 200)
    const calls = sb.rpc.mock.calls.filter((c) => c[0] === 'app_search')
    expect(calls).toHaveLength(2)
    expect(sb.rpc.mock.calls.filter((c) => c[0] === 'app_search_archive')).toHaveLength(2)
    expect(r.events.map((e) => e.id)).toEqual(['a', 'b', 'c'])
    expect(r.events[1].found_by).toBe('ב')
  })

  it('one call for digits-only text', async () => {
    sb.rpc.mockResolvedValue({ data: { events: [], people: [], rows: [] }, error: null })
    await runSearch(directFilter('12345'), 50)
    expect(sb.rpc.mock.calls.filter((c) => c[0] === 'app_search')).toHaveLength(1)
  })

  it('throws when an RPC errors', async () => {
    sb.rpc.mockImplementation(async (name: string) =>
      name === 'app_search_archive'
        ? { data: null, error: { message: 'x', code: '42501' } }
        : { data: { events: [], people: [] }, error: null },
    )
    await expect(runSearch({ ...directFilter('12345'), source: 'both' }, 50)).rejects.toThrow()
  })
})

describe('runSearch by role', () => {
  beforeEach(() => {
    sb.rpc.mockResolvedValue({ data: { events: [], people: [], rows: [] }, error: null })
  })
  it('never calls the archive for a shift lead or a responder, even when the filter asks', async () => {
    for (const role of ['lead', 'responder'] as const) {
      sb.rpc.mockClear()
      const r = await runSearch({ ...directFilter('גשר'), source: 'archive' }, 50, role)
      expect(sb.rpc.mock.calls.filter((c) => c[0] === 'app_search_archive')).toHaveLength(0)
      expect(sb.rpc.mock.calls[0][1].p_filter.source).toBe('new')
      expect(r.archive).toEqual([])
    }
  })
  it('leaves the slow old site out unless the search was expanded to it', async () => {
    await runWith(directFilter('גשר'), 5, { role: 'admin' })
    expect(sb.rpc.mock.calls.map((c) => c[0])).toEqual(['app_search'])
  })
  it('skips the archive for a volunteer status, which old reports cannot be filtered by', async () => {
    const filter = { intent: 'find', entity: 'both', source: 'both', volunteer_status: 'phone_training' } as const
    await runWith(filter, 5, { role: 'admin' })
    expect(sb.rpc.mock.calls.map((c) => c[0])).toEqual(['app_search'])
  })
  it('skips the archive for conditions, which old reports have no data for', async () => {
    const filter = { intent: 'find', entity: 'events', source: 'both', conditions: [{ field: 'origin', op: 'is', values: ['shift'] }] } as const
    await runWith({ ...filter, conditions: [...filter.conditions].map((c) => ({ ...c, values: [...c.values] })) }, 5, { role: 'admin' })
    expect(sb.rpc.mock.calls.map((c) => c[0])).toEqual(['app_search'])
    expect(sb.rpc.mock.calls[0][1].p_filter.conditions).toEqual([{ field: 'origin', op: 'is', values: ['shift'] }])
  })
  it('never shows a responder an event that is not released, in the page or in the window', async () => {
    const open = { id: 'open', event_date: '2026-11-01', origin: 'manual', police_event_id: '9', patrol_callsign: '900', road: { name: '6' }, event_type: { name: 'תאונה' } }
    const early = { ...open, id: 'early', police_event_id: null }
    sb.rpc.mockResolvedValue({ data: { events: [{ id: 'open', found_by: 'א' }, { id: 'early', found_by: 'א' }], people: [] }, error: null })
    sb.inFn.mockResolvedValue({ data: [open, early], error: null })
    const filter = { intent: 'find', entity: 'events', source: 'new', road: '6' } as const
    expect((await runSearch(filter, 50, 'responder')).events.map((e) => e.id)).toEqual(['open'])
    expect((await runSearch(filter, 50, 'lead')).events.map((e) => e.id)).toEqual(['open', 'early'])
    expect((await suggest('123', 'responder')).events.map((e) => e.id)).toEqual(['open'])
  })
  it('finds a responder their released events behind five that are not released', async () => {
    const event = (id: string, number: string | null) => ({ id, event_date: '2026-11-01', origin: 'manual', police_event_id: number, patrol_callsign: '900', road: { name: '6' }, event_type: { name: 'תאונה' } })
    const rows = [...['1', '2', '3', '4', '5'].map((id) => event(id, null)), event('open', '9')]
    sb.rpc.mockImplementation(async (_name: string, args: { p_mode: string; p_limit?: number }) => {
      const limit = args.p_mode === 'suggest' ? 5 : (args.p_limit ?? 200)
      return { data: { events: rows.slice(0, limit).map((row) => ({ id: row.id, found_by: 'א' })), people: [] }, error: null }
    })
    sb.inFn.mockImplementation(async (_c: string, ids: string[]) => ({ data: rows.filter((row) => ids.includes(row.id)), error: null }))
    expect((await suggest('123', 'responder')).events.map((e) => e.id)).toEqual(['open'])
  })
  it('looks people up for a responder in the mode that forgives a misspelled name', async () => {
    sb.rpc.mockImplementation(async (_name: string, args: { p_mode: string; p_filter: { entity: string } }) => {
      const found = args.p_mode === 'suggest' && args.p_filter.entity === 'people'
      return { data: { events: [], people: found ? [{ id: 'yossi' }] : [] }, error: null }
    })
    expect((await suggest('יוסו', 'responder')).people.map((p) => p.id)).toEqual(['yossi'])
  })
  it('passes the typing session to the archive so it audits once', async () => {
    await runWith({ ...directFilter('גשר'), source: 'both' }, 5, { role: 'admin', session: 's-1' })
    expect(sb.rpc).toHaveBeenCalledWith('app_search_archive', expect.objectContaining({ p_session: 's-1' }))
  })
  it('reports the keys a responder cannot use', async () => {
    const r = await runSearch({ ...directFilter(''), entity: 'people', volunteer_status: 'active_volunteer' }, 50, 'responder')
    expect(r.dropped.map((d) => d.key)).toEqual(['volunteer_status'])
    expect(sb.rpc.mock.calls[0][1].p_filter).not.toHaveProperty('volunteer_status')
  })
})

type SearchArgs = { p_mode?: string; p_filter: { text?: string; road?: string; entity: string } }

describe('contacts in the search', () => {
  const dani = { id: 'dani', full_name: 'דני כהן', callsign: '214', phone: '0501234567', email: 'd@example.com' }
  const danit = { id: 'danit', full_name: 'דנית לוי', callsign: '318', phone: '0507654321', email: 'l@example.com' }

  beforeEach(() => {
    // The only person this responder ever shared an event with.
    const seen = { id: 'dani', full_name: 'דני כהן', callsign: '214', volunteer_status: 'active_volunteer' }
    sb.rpc.mockResolvedValue({ data: { events: [], people: [seen] }, error: null })
    directory.searchContacts.mockResolvedValue([dani, danit])
  })

  it('suggests a responder people they never worked with, with phones', async () => {
    const { people } = await suggest('דני', 'responder')
    expect(people.map((p) => [p.id, p.phone])).toEqual([['dani', '0501234567'], ['danit', '0507654321']])
  })

  it('shows them in the full results too', async () => {
    const { people } = await runSearch(directFilter('דני'), 50, 'responder')
    expect(people.map((p) => p.id)).toEqual(['dani', 'danit'])
  })

  it('offers them when a name in a sentence fits several people', async () => {
    expect((await resolvePeople('דני', 'responder')).map((p) => p.id)).toEqual(['dani', 'danit'])
  })

  it('never goes over the number of people asked for', async () => {
    expect((await runSearch(directFilter('דני'), 1, 'responder')).people).toHaveLength(1)
  })
})

describe('suggestions for a road', () => {
  const event = (id: string, road: string) => ({ id, event_date: '2026-11-01', origin: 'manual', police_event_id: '9', patrol_callsign: '900', road: { name: road }, event_type: { name: 'תאונה' } })
  const rows = [event('plate-with-6', '1'), event('both', '6'), event('on-road-6', '6')]
  const hit = (id: string, found_by: string) => ({ id, found_by })

  beforeEach(() => {
    sb.rpc.mockImplementation(async (_name: string, { p_filter }: SearchArgs) => {
      const events = p_filter.road === '6'
        ? [hit('both', 'כביש 6'), hit('on-road-6', 'כביש 6')]
        : p_filter.text ? [hit('plate-with-6', 'לוחית 46'), hit('both', 'לוחית 66')] : []
      return { data: { events: p_filter.entity === 'people' ? [] : events, people: [] }, error: null }
    })
    sb.inFn.mockImplementation(async (_c: string, ids: string[]) => ({ data: rows.filter((row) => ids.includes(row.id)), error: null }))
  })

  it.each(['admin', 'lead', 'responder'] as const)('puts events on the road before events that only hold its number (%s)', async (role) => {
    const { events } = await suggest('כביש 6', role)
    expect(events.map((e) => [e.id, e.found_by])).toEqual([
      ['both', 'כביש 6'],
      ['on-road-6', 'כביש 6'],
      ['plate-with-6', 'לוחית 46'],
    ])
  })

  it('narrows the road by the words around it', async () => {
    await suggest('אירועים בכביש 6 גשר', 'lead')
    const roadCalls = sb.rpc.mock.calls.filter((c) => c[1].p_filter.road)
    expect(roadCalls.map((c) => c[1].p_filter)).toEqual([{ intent: 'find', entity: 'events', source: 'new', road: '6', text: 'גשר' }])
  })

  it('reads the road typed on the English keyboard layout', async () => {
    const { events } = await suggest('fcha 6', 'lead')
    expect(events[0].id).toBe('both')
  })

  it('still shows the loose matches when the road search fails', async () => {
    const answer = sb.rpc.getMockImplementation()!
    sb.rpc.mockImplementation(async (name: string, args: SearchArgs) =>
      args.p_filter.road ? { data: null, error: { message: 'timeout' } } : answer(name, args),
    )
    expect((await suggest('כביש 6', 'lead')).events.map((e) => e.id)).toEqual(['plate-with-6', 'both'])
  })

  it('searches the words alone when no road number is typed', async () => {
    await suggest('כביש', 'lead')
    expect(sb.rpc.mock.calls.some((c) => c[1].p_filter.road)).toBe(false)
  })
})

describe('archive suggestions for a road', () => {
  const archiveFilter = async (text: string) => {
    sb.rpc.mockResolvedValue({ data: { rows: [{ event_fk: 'old' }] }, error: null })
    expect(await suggestArchive(text, 's-1')).toEqual([{ event_fk: 'old' }])
    expect(sb.rpc).toHaveBeenCalledTimes(1)
    expect(sb.rpc.mock.calls[0][1].p_session).toBe('s-1')
    return sb.rpc.mock.calls[0][1].p_filter
  }

  it('looks for reports on the road, in one audited search', async () => {
    const filter = await archiveFilter('כביש 6 גשר')
    expect(filter).toEqual({ intent: 'find', entity: 'events', source: 'archive', road: '6', text: 'גשר' })
  })

  it('looks for the words when no road number is typed', async () => {
    const filter = await archiveFilter('כביש החוף')
    expect(filter).toEqual({ intent: 'find', entity: 'events', source: 'archive', text: 'כביש החוף' })
  })
})

describe('runSearch errors and hydration', () => {
  it('resolves the responder-freeze token in the hydration select', async () => {
    sb.rpc.mockImplementation(async (name: string) =>
      name === 'app_search'
        ? { data: { events: [{ id: 'a', found_by: 'x' }], people: [] }, error: null }
        : { data: { rows: [] }, error: null },
    )
    sb.inFn.mockResolvedValue({ data: [{ id: 'a' }], error: null })
    await runSearch(directFilter('12345'), 50)
    expect(sb.select).toHaveBeenCalledTimes(1)
    expect(sb.select.mock.calls[0][0]).not.toContain('__responder_freeze_fields__')
    expect(sb.select.mock.calls[0][0]).toContain('frozen_over_60km')
  })

  it('embeds event-owned and responder-owned treated plates', async () => {
    sb.rpc.mockImplementation(async (name: string) =>
      name === 'app_search'
        ? { data: { events: [{ id: 'a', found_by: 'x' }], people: [] }, error: null }
        : { data: { rows: [] }, error: null },
    )
    sb.inFn.mockResolvedValue({ data: [{ id: 'a' }], error: null })
    await runSearch(directFilter('12345'), 50)
    const select: string = sb.select.mock.calls[0][0]
    expect(select).toContain('shared_plates:event_treated_plates!event_treated_plates_event_id_fkey(')
    const responders = select.indexOf('responders:event_responders(')
    const owned = select.indexOf('treated_plates:event_treated_plates!event_treated_plates_event_responder_id_fkey(')
    expect(responders).toBeGreaterThan(-1)
    expect(owned).toBeGreaterThan(responders)
    // The responder plates sit inside the responders embed, not after it.
    let depth = 0
    for (const ch of select.slice(responders, owned)) depth += ch === '(' ? 1 : ch === ')' ? -1 : 0
    expect(depth).toBe(1)
    expect(select.split('(').length).toBe(select.split(')').length)
  })

  it('throws when app_search errors', async () => {
    sb.rpc.mockImplementation(async (name: string) =>
      name === 'app_search'
        ? { data: null, error: { message: 'x' } }
        : { data: { rows: [] }, error: null },
    )
    await expect(runSearch(directFilter('12345'), 50)).rejects.toThrow('x')
  })

  it('throws when hydration errors', async () => {
    sb.rpc.mockImplementation(async (name: string) =>
      name === 'app_search'
        ? { data: { events: [{ id: 'a', found_by: 'x' }], people: [] }, error: null }
        : { data: { rows: [] }, error: null },
    )
    sb.inFn.mockResolvedValue({ data: null, error: { message: 'hydrate failed' } })
    await expect(runSearch(directFilter('12345'), 50)).rejects.toThrow('hydrate failed')
  })
})

describe('reports', () => {
  it('reportCounts and reportChipRemoved call the RPCs', async () => {
    await reportCounts('l', { events: 1, archive: 2, people: 3 })
    expect(sb.rpc).toHaveBeenCalledWith('set_smart_search_log_counts', { p_id: 'l', p_events: 1, p_archive: 2, p_people: 3 })
    await reportChipRemoved('l')
    expect(sb.rpc).toHaveBeenCalledWith('mark_smart_search_chip_removed', { p_id: 'l' })
  })
})
