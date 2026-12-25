import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'

const { from } = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('../supabase', () => ({ supabase: { from } }))

import { REPORT_KINDS } from './registry'
import type { ReportKind, ReportTableRow } from './types'
import { undoableActionRun, undoableCommandRun } from './undoActions'
import { UNDO_WINDOW_MS, createUndoQueue, withoutPendingRows, type UndoHandlers } from './undoQueue'

const kmGap = REPORT_KINDS.find((kind) => kind.id === 'km_discrepancy') as ReportKind
const keepLeadKm = kmGap.commands?.find((command) => command.id === 'keep_lead_km')
if (!keepLeadKm) throw new Error('keep_lead_km command is missing')

const gapRow: ReportTableRow = {
  id: 'e1:a1',
  eventId: 'e1',
  assignmentId: 'a1',
  actionValue: 18,
  values: [],
}
const siblingRow: ReportTableRow = { id: 'e1:a2', eventId: 'e1', assignmentId: 'a2', actionValue: 5, values: [] }
const otherEventRow: ReportTableRow = { id: 'e2:a3', eventId: 'e2', assignmentId: 'a3', actionValue: 9, values: [] }

function handlers(): UndoHandlers & { [key in keyof UndoHandlers]: Mock<UndoHandlers[key]> } {
  return { onCommitted: vi.fn(), onFailed: vi.fn(), onUndone: vi.fn() }
}

type Writes = { inserts: { table: string; row: unknown }[]; updates: { table: string; values: unknown }[] }

function fakeDatabase(): Writes {
  const writes: Writes = { inserts: [], updates: [] }
  from.mockImplementation((table: string) => ({
    upsert: vi.fn(async (row: unknown) => {
      writes.inserts.push({ table, row })
      return { error: null }
    }),
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        single: vi.fn(async () => ({
          data: { id: 'a1', total_km: 10, odometer_start: 100, odometer_end: 118 },
          error: null,
        })),
      })),
    })),
    update: vi.fn((values: unknown) => ({
      eq: vi.fn(() => ({
        select: vi.fn(() => ({
          maybeSingle: vi.fn(async () => {
            writes.updates.push({ table, values })
            return { data: { id: 'a1' }, error: null }
          }),
        })),
      })),
    })),
  }))
  return writes
}

describe('the km gap report asks for no confirmation', () => {
  it('turns undo on for the report, and for no other report', () => {
    expect(kmGap.undoableActions).toBe(true)
    const others = REPORT_KINDS.filter((kind) => kind.id !== 'km_discrepancy')
    expect(others.filter((kind) => kind.undoableActions)).toEqual([])
  })

  it('gives every action button of the report an undo line in Hebrew', () => {
    expect(kmGap.action?.undoMessage?.(gapRow)).toContain('ק״מ האחמ״ש יוחלף ב־18 ק״מ')
    expect(keepLeadKm.undoMessage?.(gapRow)).toBe('ק״מ האחמ״ש והמתנדב יישארו כפי שהם והאירוע יוסר מהדוח')
    for (const command of kmGap.commands ?? []) {
      expect(command.undoMessage, command.id).toBeTypeOf('function')
    }
  })

  it('has no run for a report that still asks for a confirmation', () => {
    const exceptions = REPORT_KINDS.find((kind) => kind.id === 'km_exceptions') as ReportKind
    const command = exceptions.commands?.[0]
    expect(command).toBeDefined()
    expect(undoableCommandRun(exceptions, command!, gapRow)).toBeNull()
    expect(undoableActionRun(exceptions, gapRow)).toBeNull()
  })
})

describe('השארת ק״מ אחמ״ש on the km gap report', () => {
  let writes: Writes

  beforeEach(() => {
    vi.useFakeTimers()
    from.mockReset()
    writes = fakeDatabase()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('is the keep action and not the replace-with-volunteer action', async () => {
    const run = undoableCommandRun(kmGap, keepLeadKm, gapRow)
    expect(run).not.toBeNull()
    await run?.commit()

    expect(writes.updates).toEqual([])
    expect(writes.inserts).toEqual([{ table: 'km_gap_hidden_events', row: { event_id: 'e1' } }])
  })

  it('leaves the shift lead km and the volunteer km as stored: no table of km is read or written', async () => {
    const run = undoableCommandRun(kmGap, keepLeadKm, gapRow)
    await run?.commit()

    const tables = from.mock.calls.map((call) => call[0])
    expect(tables).toEqual(['km_gap_hidden_events'])
  })

  it('takes the whole event off the report at the click, before anything is written', () => {
    const run = undoableCommandRun(kmGap, keepLeadKm, gapRow)
    const queue = createUndoQueue()
    queue.schedule(run!.meta, run!.commit, handlers())

    const shown = withoutPendingRows([gapRow, siblingRow, otherEventRow], queue.pending())

    expect(shown.map((row) => row.id)).toEqual(['e2:a3'])
    expect(from).not.toHaveBeenCalled()
  })

  it('writes the hide once after five seconds and nothing else', async () => {
    const run = undoableCommandRun(kmGap, keepLeadKm, gapRow)
    const queue = createUndoQueue()
    const h = handlers()
    queue.schedule(run!.meta, run!.commit, h)

    await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS - 1)
    expect(from).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(writes.inserts).toEqual([{ table: 'km_gap_hidden_events', row: { event_id: 'e1' } }])
    expect(writes.updates).toEqual([])
    expect(h.onCommitted).toHaveBeenCalledTimes(1)
  })

  it('undo brings the event back and nothing was ever written', async () => {
    const run = undoableCommandRun(kmGap, keepLeadKm, gapRow)
    const queue = createUndoQueue()
    const h = handlers()
    const id = queue.schedule(run!.meta, run!.commit, h)
    expect(withoutPendingRows([gapRow, siblingRow], queue.pending())).toEqual([])

    expect(queue.undo(id)).toBe(true)
    await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS * 2)

    expect(withoutPendingRows([gapRow, siblingRow], queue.pending())).toEqual([gapRow, siblingRow])
    expect(from).not.toHaveBeenCalled()
    expect(h.onUndone).toHaveBeenCalledTimes(1)
  })
})

describe('החלפת הקילומטרים on the km gap report', () => {
  let writes: Writes

  beforeEach(() => {
    vi.useFakeTimers()
    from.mockReset()
    writes = fakeDatabase()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('takes only the clicked row off the list and writes nothing yet', () => {
    const run = undoableActionRun(kmGap, gapRow)
    const queue = createUndoQueue()
    queue.schedule(run!.meta, run!.commit, handlers())

    const shown = withoutPendingRows([gapRow, siblingRow], queue.pending())

    expect(shown.map((row) => row.id)).toEqual(['e1:a2'])
    expect(from).not.toHaveBeenCalled()
  })

  it('replaces the shift lead km with the volunteer km after five seconds', async () => {
    const run = undoableActionRun(kmGap, gapRow)
    const queue = createUndoQueue()
    queue.schedule(run!.meta, run!.commit, handlers())

    await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS)

    expect(writes.updates).toHaveLength(1)
    expect(writes.updates).toEqual([
      { table: 'event_responders', values: expect.objectContaining({ total_km: 18 }) },
    ])
    expect(writes.inserts).toEqual([])
  })

  it('undo restores the row and the stored km, because the write never happened', async () => {
    const run = undoableActionRun(kmGap, gapRow)
    const queue = createUndoQueue()
    const id = queue.schedule(run!.meta, run!.commit, handlers())

    await vi.advanceTimersByTimeAsync(4000)
    expect(queue.undo(id)).toBe(true)
    await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS * 2)

    expect(withoutPendingRows([gapRow], queue.pending())).toEqual([gapRow])
    expect(writes.updates).toEqual([])
    expect(from).not.toHaveBeenCalled()
  })

  it('writes a click that is still waiting when the person leaves the report', async () => {
    const run = undoableActionRun(kmGap, gapRow)
    const queue = createUndoQueue()
    queue.schedule(run!.meta, run!.commit, handlers())

    await queue.flush()

    expect(writes.updates).toHaveLength(1)
  })

  it('reports a refused write so the row comes back', async () => {
    from.mockImplementation(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({ single: vi.fn(async () => ({ data: null, error: { message: 'denied' } })) })),
      })),
    }))
    const run = undoableActionRun(kmGap, gapRow)
    const queue = createUndoQueue()
    const h = handlers()
    queue.schedule(run!.meta, run!.commit, h)

    await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS)

    expect(h.onFailed).toHaveBeenCalledTimes(1)
    expect(withoutPendingRows([gapRow], queue.pending())).toEqual([gapRow])
  })
})
