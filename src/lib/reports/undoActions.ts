import type { PendingRowAction } from './undoQueue'
import type { ReportKind, ReportRowCommand, ReportTableRow } from './types'

export type UndoableRun = {
  meta: PendingRowAction
  /** The line on the undo bar. */
  message: string
  /** The write; it runs only when the undo window ends without an undo. */
  commit: () => Promise<void>
  successToast: string
  failToast: string
  /** What the list does once the write succeeded. */
  afterCommit: 'drop_row' | 'reload'
}

const KM_REPLACED_TOAST = 'הקילומטרים עודכנו'
const KM_REPLACE_FAILED_TOAST = 'עדכון הקילומטרים נכשל. בדקו את החיבור ונסו שוב.'

/** The km-replace button of a report that runs actions with undo; null when the report asks for a confirmation instead. */
export function undoableActionRun(kind: ReportKind, row: ReportTableRow): UndoableRun | null {
  const action = kind.action
  if (!kind.undoableActions || !action?.undoMessage) return null
  return {
    meta: { rowId: row.id, eventId: row.eventId, wholeEvent: false },
    message: action.undoMessage(row),
    commit: () => action.apply(row),
    successToast: KM_REPLACED_TOAST,
    failToast: KM_REPLACE_FAILED_TOAST,
    afterCommit: 'drop_row',
  }
}

/** A row command of a report that runs actions with undo; null when the report asks for a confirmation instead. */
export function undoableCommandRun(
  kind: ReportKind,
  command: ReportRowCommand,
  row: ReportTableRow,
): UndoableRun | null {
  if (!kind.undoableActions || !command.undoMessage) return null
  return {
    meta: { rowId: row.id, eventId: row.eventId, wholeEvent: Boolean(command.settlesWholeEvent) },
    message: command.undoMessage(row),
    commit: () => command.apply(row),
    successToast: command.successToast,
    failToast: command.failToast,
    afterCommit: 'reload',
  }
}
