import type { ReportTableRow } from './types'

/** How long the undo bar stays before the action is written. */
export const UNDO_WINDOW_MS = 5000

export type PendingRowAction = {
  rowId: string
  eventId?: string
  /** True when the action settles every row of the event, not only this one. */
  wholeEvent: boolean
}

export type PendingEntry = { id: number; meta: PendingRowAction }

export type UndoHandlers = {
  /** Runs right after a successful write, before the entry leaves the pending list. */
  onCommitted: () => void
  /** Runs right after a failed write, before the entry leaves the pending list. */
  onFailed: (error: unknown) => void
  /** Runs when the person pressed undo in time. */
  onUndone: () => void
}

type Timers = {
  set: (callback: () => void, ms: number) => unknown
  clear: (handle: unknown) => void
}

type QueueEntry = {
  id: number
  meta: PendingRowAction
  commit: () => Promise<void>
  handlers: UndoHandlers
  timer: unknown
  writing: Promise<void> | null
}

export type UndoQueue = {
  schedule: (meta: PendingRowAction, commit: () => Promise<void>, handlers: UndoHandlers) => number
  undo: (id: number) => boolean
  flush: () => Promise<void>
  pending: () => PendingEntry[]
}

type UndoQueueOptions = {
  windowMs?: number
  onChange?: (entries: PendingEntry[]) => void
  timers?: Timers
}

const browserTimers: Timers = {
  set: (callback, ms) => setTimeout(callback, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
}

/**
 * Holds report actions back for the undo window, then writes them.
 * Nothing is written before the window ends, so an undo has nothing to restore.
 * An entry stays in `pending()` while its write is in flight, so its row stays hidden.
 */
export function createUndoQueue(options: UndoQueueOptions = {}): UndoQueue {
  const windowMs = options.windowMs ?? UNDO_WINDOW_MS
  const timers = options.timers ?? browserTimers
  const entries = new Map<number, QueueEntry>()
  let nextId = 1

  function pending(): PendingEntry[] {
    return [...entries.values()].map(({ id, meta }) => ({ id, meta }))
  }

  function notify() {
    options.onChange?.(pending())
  }

  function write(entry: QueueEntry): Promise<void> {
    if (entry.writing) return entry.writing
    timers.clear(entry.timer)
    entry.writing = (async () => {
      try {
        await entry.commit()
        entry.handlers.onCommitted()
      } catch (error) {
        entry.handlers.onFailed(error)
      } finally {
        entries.delete(entry.id)
        notify()
      }
    })()
    return entry.writing
  }

  function schedule(
    meta: PendingRowAction,
    commit: () => Promise<void>,
    handlers: UndoHandlers,
  ): number {
    const id = nextId++
    const entry: QueueEntry = { id, meta, commit, handlers, timer: null, writing: null }
    entry.timer = timers.set(() => void write(entry), windowMs)
    entries.set(id, entry)
    notify()
    return id
  }

  function undo(id: number): boolean {
    const entry = entries.get(id)
    if (!entry || entry.writing) return false
    timers.clear(entry.timer)
    entries.delete(id)
    entry.handlers.onUndone()
    notify()
    return true
  }

  async function flush(): Promise<void> {
    await Promise.all([...entries.values()].map(write))
  }

  return { schedule, undo, flush, pending }
}

/** The rows still shown while actions wait: a waiting action takes its row, or its whole event, off the list. */
export function withoutPendingRows(rows: ReportTableRow[], pending: PendingEntry[]): ReportTableRow[] {
  if (pending.length === 0) return rows
  const hiddenRowIds = new Set(pending.map((entry) => entry.meta.rowId))
  const hiddenEventIds = new Set(
    pending.flatMap((entry) =>
      entry.meta.wholeEvent && entry.meta.eventId ? [entry.meta.eventId] : [],
    ),
  )
  return rows.filter(
    (row) => !hiddenRowIds.has(row.id) && !(row.eventId && hiddenEventIds.has(row.eventId)),
  )
}
