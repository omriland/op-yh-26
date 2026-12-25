import { formatNumber } from '../format'
import { initialPeriod, periodToRange } from '../periodRange'
import type { ReportKind, ReportTableRow, ReportViewer } from './types'

export type ReportCaseCount =
  | { state: 'loading' }
  | { state: 'failed' }
  | { state: 'ready'; count: number; period: string }

function countCases(kind: ReportKind, rows: ReportTableRow[]): number {
  if (kind.caseCount === 'groups') return new Set(rows.map((row) => row.groupKey)).size
  return rows.length
}

/** Counts the cases a report shows when it opens, so the card and the report agree. */
export async function loadReportCaseCount(
  kind: ReportKind,
  viewer: ReportViewer,
  now: Date = new Date(),
): Promise<number> {
  const range = periodToRange(initialPeriod(kind.defaultRecentDays, now), now)
  const rows = await kind.load({ ...range, viewer })
  return countCases(kind, rows)
}

export function caseCountLabel(count: number): string {
  if (count === 0) return 'אין מקרים'
  if (count === 1) return 'מקרה אחד'
  return `${formatNumber(count)} מקרים`
}

export function openingPeriodLabel(kind: Pick<ReportKind, 'defaultRecentDays'>): string {
  return kind.defaultRecentDays ? `ב־${kind.defaultRecentDays} הימים האחרונים` : 'מתחילת החודש'
}
