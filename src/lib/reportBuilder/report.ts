import { filterText } from './pageData'
import type { ReportData } from '../../../supabase/functions/_shared/reportQueries'

/** One version of a report: which numbers it needs, and the page Claude wrote for them. */
export type Report = {
  data: ReportData
  page: string
  /** What the manager asked for so far. A number they wrote themselves may appear on the page. */
  asked: string[]
}

/** Whether the title, the names of the tables or the page itself speak of a filter, as in "אירועים בכביש 40". */
export function isFilterNamed({ data, page }: Report, index: number): boolean {
  const { field, values } = data.filters[index]
  const words = [data.title, ...data.queries.map(({ label }) => label), page].join(' ')
  const shownValues = values.map((value) => filterText({ field, op: 'is', values: [value] }).split(': ')[1])
  return shownValues.some((value) => words.includes(value))
}

export const REPORT_KIND_LABELS = { table: 'טבלה', flexible: 'דוח גמיש' } as const
