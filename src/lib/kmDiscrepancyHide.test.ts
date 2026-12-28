import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from } = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('./supabase', () => ({ supabase: { from } }))

import {
  buildKmDiscrepancyRows,
  hideEventFromKmDiscrepancy,
  loadHiddenKmDiscrepancyEventIds,
  loadKmDiscrepancyReport,
  type KmDiscrepancyEventSource,
} from './kmDiscrepancyReport'
import { REPORT_KINDS } from './reports/registry'

const range = { from: '2026-08-01', to: '2026-08-31' }

function gappedEvent(id: string, responderIds: string[]): KmDiscrepancyEventSource {
  return {
    id,
    event_date: '2026-08-10',
    is_cancelled: false,
    police_event_id: `P-${id}`,
    location: 'צומת',
    road: { name: 'כביש 1' },
    shift_lead: { full_name: 'ליאור', callsign: 'L1' },
    responders: responderIds.map((responderId) => ({
      id: `a-${id}-${responderId}`,
      responder_id: responderId,
      status: 'done' as const,
      total_km: 10,
      odometer_start: 100,
      odometer_end: 128,
      profile: { full_name: `מתנדב ${responderId}`, callsign: responderId },
    })),
  }
}

describe('hiding an event from the km gap report', () => {
  beforeEach(() => {
    from.mockReset()
  })

  it('drops every row of a hidden event and keeps the others', () => {
    const rows = buildKmDiscrepancyRows(
      [gappedEvent('hidden', ['r1', 'r2']), gappedEvent('shown', ['r3'])],
      range,
      new Set(['hidden']),
    )
    expect(rows.map((row) => row.event_id)).toEqual(['shown'])
  })

  it('shows everything when nothing is hidden', () => {
    const rows = buildKmDiscrepancyRows([gappedEvent('a', ['r1', 'r2'])], range)
    expect(rows).toHaveLength(2)
  })

  it('leaves the shift lead km and the volunteer km untouched on the rows that remain', () => {
    const [row] = buildKmDiscrepancyRows(
      [gappedEvent('hidden', ['r1']), gappedEvent('shown', ['r2'])],
      range,
      new Set(['hidden']),
    )
    expect(row?.lead_km).toBe(10)
    expect(row?.responder_km).toBe(28)
  })

  it('saves the hide as one row with only the event id, in its own table', async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null })
    from.mockReturnValue({ upsert })

    await hideEventFromKmDiscrepancy('event-1')

    expect(from).toHaveBeenCalledTimes(1)
    expect(from).toHaveBeenCalledWith('km_gap_hidden_events')
    expect(upsert).toHaveBeenCalledWith(
      { event_id: 'event-1' },
      { onConflict: 'event_id', ignoreDuplicates: true },
    )
  })

  it('never writes to events or event_responders when hiding', async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null })
    from.mockReturnValue({ upsert })

    await hideEventFromKmDiscrepancy('event-1')

    const touched = from.mock.calls.map((call) => call[0])
    expect(touched).not.toContain('event_responders')
    expect(touched).not.toContain('events')
  })

  it('reports a failed save so the row stays on screen', async () => {
    from.mockReturnValue({ upsert: vi.fn().mockResolvedValue({ error: { message: 'denied' } }) })
    await expect(hideEventFromKmDiscrepancy('event-1')).rejects.toThrow('denied')
  })

  it('reads the hidden event ids as a set', async () => {
    from.mockReturnValue({
      select: vi.fn().mockResolvedValue({
        data: [{ event_id: 'e1' }, { event_id: 'e2' }],
        error: null,
      }),
    })
    expect(await loadHiddenKmDiscrepancyEventIds()).toEqual(new Set(['e1', 'e2']))
  })

  it('treats a missing table as nothing hidden, so the report still opens before the table exists', async () => {
    from.mockReturnValue({
      select: vi.fn().mockResolvedValue({ data: null, error: { code: '42P01', message: 'missing' } }),
    })
    expect(await loadHiddenKmDiscrepancyEventIds()).toEqual(new Set())
  })

  it('fails the load on any other read error instead of showing hidden events', async () => {
    from.mockReturnValue({
      select: vi.fn().mockResolvedValue({ data: null, error: { code: '42501', message: 'denied' } }),
    })
    await expect(loadHiddenKmDiscrepancyEventIds()).rejects.toThrow('denied')
  })

  it('loads the report without the hidden events', async () => {
    const eventsQuery = {
      select: vi.fn().mockReturnThis(),
      gte: vi.fn().mockReturnThis(),
      lte: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      range: vi.fn().mockResolvedValue({
        data: [gappedEvent('hidden', ['r1']), gappedEvent('shown', ['r2'])],
        error: null,
      }),
    }
    from.mockImplementation((table: string) =>
      table === 'events'
        ? eventsQuery
        : { select: vi.fn().mockResolvedValue({ data: [{ event_id: 'hidden' }], error: null }) },
    )

    const rows = await loadKmDiscrepancyReport(range.from, range.to)

    expect(rows.map((row) => row.event_id)).toEqual(['shown'])
  })
})

describe('the keep-shift-lead-km button on the km gap report', () => {
  const kind = REPORT_KINDS.find((item) => item.id === 'km_discrepancy')
  const command = kind?.commands?.find((item) => item.id === 'keep_lead_km')

  beforeEach(() => {
    from.mockReset()
  })

  it('is the only extra action and is labelled in Hebrew', () => {
    expect(kind?.commands).toHaveLength(1)
    expect(command?.label).toBe('השארת ק״מ אחמ״ש')
  })

  it('shows for an admin on a row with an event, and not otherwise', () => {
    const row = { id: 'r', eventId: 'e1', values: [] }
    expect(command?.visible?.(row, { userId: 'u', isAdmin: true })).toBe(true)
    expect(command?.visible?.(row, { userId: 'u', isAdmin: false })).toBe(false)
    expect(command?.visible?.({ id: 'r', values: [] }, { userId: 'u', isAdmin: true })).toBe(false)
  })

  it('hides the row event and nothing else when applied', async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null })
    from.mockReturnValue({ upsert })

    await command?.apply({ id: 'r', eventId: 'e1', assignmentId: 'a1', values: [] })

    expect(from.mock.calls).toEqual([['km_gap_hidden_events']])
    expect(upsert.mock.calls[0]?.[0]).toEqual({ event_id: 'e1' })
  })

  it('refuses a row without an event', async () => {
    await expect(command?.apply({ id: 'r', values: [] })).rejects.toThrow('missing event')
    expect(from).not.toHaveBeenCalled()
  })

  it('says in the confirmation that both km figures stay as they are', () => {
    const body = command?.confirmBody({ id: 'r', values: [] }) ?? ''
    expect(body).toContain('הקילומטרים של האחמ״ש יישארו כפי שהם')
    expect(body).toContain('הקילומטרים של המתנדב לא ישתנו')
  })
})
