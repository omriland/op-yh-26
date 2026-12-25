import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import {
  UNDO_WINDOW_MS,
  createUndoQueue,
  withoutPendingRows,
  type PendingEntry,
  type PendingRowAction,
  type UndoHandlers,
} from './undoQueue'
import type { ReportTableRow } from './types'

function handlers(): UndoHandlers & {
  onCommitted: Mock<UndoHandlers['onCommitted']>
  onFailed: Mock<UndoHandlers['onFailed']>
  onUndone: Mock<UndoHandlers['onUndone']>
} {
  return { onCommitted: vi.fn(), onFailed: vi.fn(), onUndone: vi.fn() }
}

const rowAction: PendingRowAction = { rowId: 'r1', eventId: 'e1', wholeEvent: false }

describe('the undo window', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('is five seconds', () => {
    expect(UNDO_WINDOW_MS).toBe(5000)
  })

  it('writes nothing while the window is open', async () => {
    const commit = vi.fn().mockResolvedValue(undefined)
    createUndoQueue().schedule(rowAction, commit, handlers())

    await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS - 1)

    expect(commit).not.toHaveBeenCalled()
  })

  it('writes once when the window ends without an undo', async () => {
    const commit = vi.fn().mockResolvedValue(undefined)
    const h = handlers()
    createUndoQueue().schedule(rowAction, commit, h)

    await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS)
    await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS * 2)

    expect(commit).toHaveBeenCalledTimes(1)
    expect(h.onCommitted).toHaveBeenCalledTimes(1)
    expect(h.onUndone).not.toHaveBeenCalled()
  })

  it('never writes after an undo, even once the window would have ended', async () => {
    const commit = vi.fn().mockResolvedValue(undefined)
    const h = handlers()
    const queue = createUndoQueue()
    const id = queue.schedule(rowAction, commit, h)

    await vi.advanceTimersByTimeAsync(2000)
    expect(queue.undo(id)).toBe(true)
    await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS * 3)

    expect(commit).not.toHaveBeenCalled()
    expect(h.onUndone).toHaveBeenCalledTimes(1)
    expect(h.onCommitted).not.toHaveBeenCalled()
    expect(queue.pending()).toEqual([])
  })

  it('refuses an undo once the window has ended', async () => {
    const commit = vi.fn().mockResolvedValue(undefined)
    const h = handlers()
    const queue = createUndoQueue()
    const id = queue.schedule(rowAction, commit, h)

    await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS)

    expect(queue.undo(id)).toBe(false)
    expect(h.onUndone).not.toHaveBeenCalled()
    expect(commit).toHaveBeenCalledTimes(1)
  })

  it('keeps the entry pending while the write is in flight, so the row stays hidden', async () => {
    let finishWrite: () => void = () => {}
    const commit = vi.fn(() => new Promise<void>((resolve) => (finishWrite = resolve)))
    const queue = createUndoQueue()
    const id = queue.schedule(rowAction, commit, handlers())

    await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS)
    expect(queue.pending().map((entry) => entry.id)).toEqual([id])
    expect(queue.undo(id)).toBe(false)

    finishWrite()
    await vi.advanceTimersByTimeAsync(0)
    expect(queue.pending()).toEqual([])
  })

  it('reports a failed write so the row can come back', async () => {
    const commit = vi.fn().mockRejectedValue(new Error('denied'))
    const h = handlers()
    const queue = createUndoQueue()
    queue.schedule(rowAction, commit, h)

    await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS)

    expect(h.onFailed).toHaveBeenCalledTimes(1)
    expect(h.onFailed).toHaveBeenCalledWith(expect.objectContaining({ message: 'denied' }))
    expect(h.onCommitted).not.toHaveBeenCalled()
    expect(queue.pending()).toEqual([])
  })

  it('runs the settle handler before the entry leaves the pending list', async () => {
    const seen: number[] = []
    const queue = createUndoQueue()
    queue.schedule(rowAction, vi.fn().mockResolvedValue(undefined), {
      ...handlers(),
      onCommitted: () => seen.push(queue.pending().length),
    })

    await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS)

    expect(seen).toEqual([1])
  })

  it('gives every action its own five seconds and its own undo', async () => {
    const first = vi.fn().mockResolvedValue(undefined)
    const second = vi.fn().mockResolvedValue(undefined)
    const queue = createUndoQueue()
    const firstId = queue.schedule(rowAction, first, handlers())
    await vi.advanceTimersByTimeAsync(3000)
    queue.schedule({ rowId: 'r2', wholeEvent: false }, second, handlers())

    await vi.advanceTimersByTimeAsync(2000)
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).not.toHaveBeenCalled()
    expect(queue.undo(firstId)).toBe(false)

    await vi.advanceTimersByTimeAsync(3000)
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('writes everything that waits when the screen closes', async () => {
    const first = vi.fn().mockResolvedValue(undefined)
    const second = vi.fn().mockResolvedValue(undefined)
    const queue = createUndoQueue()
    queue.schedule(rowAction, first, handlers())
    queue.schedule({ rowId: 'r2', wholeEvent: false }, second, handlers())

    await queue.flush()

    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
    expect(queue.pending()).toEqual([])

    await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS * 2)
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('does not write an undone action when the screen closes', async () => {
    const commit = vi.fn().mockResolvedValue(undefined)
    const queue = createUndoQueue()
    const id = queue.schedule(rowAction, commit, handlers())
    queue.undo(id)

    await queue.flush()

    expect(commit).not.toHaveBeenCalled()
  })

  it('tells the screen about every change in what waits', async () => {
    const changes: PendingEntry[][] = []
    const queue = createUndoQueue({ onChange: (entries) => changes.push(entries) })
    const id = queue.schedule(rowAction, vi.fn().mockResolvedValue(undefined), handlers())
    queue.undo(id)

    expect(changes.map((entries) => entries.length)).toEqual([1, 0])
  })
})

describe('rows while actions wait', () => {
  const rows: ReportTableRow[] = [
    { id: 'e1:a', eventId: 'e1', values: [] },
    { id: 'e1:b', eventId: 'e1', values: [] },
    { id: 'e2:c', eventId: 'e2', values: [] },
  ]

  it('shows every row when nothing waits', () => {
    expect(withoutPendingRows(rows, [])).toBe(rows)
  })

  it('takes only its own row off the list for a row action', () => {
    const shown = withoutPendingRows(rows, [
      { id: 1, meta: { rowId: 'e1:a', eventId: 'e1', wholeEvent: false } },
    ])
    expect(shown.map((row) => row.id)).toEqual(['e1:b', 'e2:c'])
  })

  it('takes the whole event off the list for an event action', () => {
    const shown = withoutPendingRows(rows, [
      { id: 1, meta: { rowId: 'e1:a', eventId: 'e1', wholeEvent: true } },
    ])
    expect(shown.map((row) => row.id)).toEqual(['e2:c'])
  })

  it('brings the rows back once the entry is gone', () => {
    expect(withoutPendingRows(rows, []).map((row) => row.id)).toEqual(['e1:a', 'e1:b', 'e2:c'])
  })
})
