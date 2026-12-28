import type { ReportData } from '../../../supabase/functions/_shared/reportQueries'

/** One version of a report: which numbers it needs, and the page Claude wrote for them. */
export type Report = {
  data: ReportData
  page: string
  /** What the manager asked for so far. A number they wrote themselves may appear on the page. */
  asked: string[]
}

export const REPORT_KIND_LABELS = { table: 'טבלה', flexible: 'דוח גמיש' } as const
