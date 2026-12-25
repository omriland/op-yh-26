import type { EventFreezeFlags } from '../eventFreeze'
import type { SortDirection, SummaryGroup, SummaryRpcRow } from './summaryReport'

export type ReportAudience = 'admin' | 'admin_and_shift_lead'

export type ReportViewer = {
  userId: string
  isAdmin: boolean
}

export type ReportInputs = {
  from?: string
  to?: string
  viewer?: ReportViewer
  group?: SummaryGroup
  days?: number
}

export type ReportColumn = {
  id: string
  header: string
  numeric?: boolean
  csvOnly?: boolean
}

export type ReportTableRow = {
  id: string
  values: string[]
  eventId?: string
  assignmentId?: string
  actionValue?: number
  groupKey?: string
  groupLabel?: string
  searchText?: string
  freeze?: EventFreezeFlags
  summaryRow?: SummaryRpcRow
}

export type ReportRowAction = {
  columnId: string
  hoverText: string
  confirmTitle: string
  confirmBody: (row: ReportTableRow) => string
  /** What the undo bar says while the action waits; used when the report has `undoableActions`. */
  undoMessage?: (row: ReportTableRow) => string
  apply: (row: ReportTableRow) => Promise<void>
}

export type ReportRowCommand = {
  id: string
  label: string
  variant: 'secondary' | 'destructive'
  confirmTitle: string
  confirmBody: (row: ReportTableRow) => string
  confirmLabel: string
  loadingLabel: string
  successToast: string
  failToast: string
  /** What the undo bar says while the command waits; used when the report has `undoableActions`. */
  undoMessage?: (row: ReportTableRow) => string
  /** The command settles the whole event, so every row of that event leaves the list while it waits. */
  settlesWholeEvent?: boolean
  visible?: (row: ReportTableRow, viewer: ReportViewer) => boolean
  apply: (row: ReportTableRow) => Promise<void>
}

export type ReportDateRange = { from: string; to: string }

/** A report whose rows are groups the viewer picks, with totals, sorting and a per-group event list. */
export type ReportGrouping = {
  options: { value: SummaryGroup; label: string }[]
  defaultValue: SummaryGroup
  columnsFor: (group: SummaryGroup, range?: ReportDateRange) => ReportColumn[]
  sortRows: (rows: ReportTableRow[], columnId: string, direction: SortDirection) => ReportTableRow[]
  totalsValues: (rows: ReportTableRow[], group: SummaryGroup, range?: ReportDateRange) => string[]
  toCsv: (rows: ReportTableRow[], group: SummaryGroup, range?: ReportDateRange) => string
  detailColumns: ReportColumn[]
  loadDetail: (row: ReportTableRow, group: SummaryGroup, range: ReportDateRange) => Promise<ReportTableRow[]>
}

/** A report with a whole-number "days" input on screen. */
export type ReportDaysInput = {
  label: string
  defaultValue: number
  isValid: (days: number) => boolean
  errorText: string
}

export type ReportKind = {
  id: string
  title: string
  includes: string
  audience: ReportAudience
  hasDateRange: boolean
  hasPeriodPicker?: boolean
  /** Opening period of the period picker; without it the report opens on the current month. */
  defaultRecentDays?: 7 | 30 | 90
  /** Shows a case count on the catalog card: each row is a case, or each group of rows is. */
  caseCount?: 'rows' | 'groups'
  searchPlaceholder?: string
  csvFilename: string
  columns: ReportColumn[]
  grouping?: ReportGrouping
  daysInput?: ReportDaysInput
  action?: ReportRowAction
  commands?: ReportRowCommand[]
  /** Every action button runs on click with no confirmation, and an undo bar stays for `UNDO_WINDOW_MS`. */
  undoableActions?: boolean
  /** Desktop table rows show a floating preview of the event while hovered or focused. */
  previewEventOnHover?: boolean
  load: (inputs: ReportInputs) => Promise<ReportTableRow[]>
}

export type ReportsNavPlacement = 'admin' | 'shift_lead' | 'none'
