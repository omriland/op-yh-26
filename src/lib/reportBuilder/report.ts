import { asHtmlText, fromHtmlText } from './htmlText'
import { filterText } from './pageData'
import type { ReportData, ReportFilter } from '../../../supabase/functions/_shared/reportQueries'

/** One version of a report: which numbers it needs, and the page Claude wrote for them. */
export type Report = {
  data: ReportData
  page: string
  /** What the manager asked for so far. A number they wrote themselves may appear on the page. */
  asked: string[]
  /** Queries of a saved report that the system no longer knows. The page may still point at them. */
  missing?: MissingQuery[]
}
/** `query` is how it was written, so it works again once the system knows it again. */
export type MissingQuery = { id: string; label: string; query: unknown }

const HEADING = /(<h1\b[^>]*>\s*)([^<]*?)(\s*<\/h1>)/gi

/** The report under another name. The heading of the page changes with it, when it is the name of the report. */
export function retitled(report: Report, title: string): Report {
  const oldTitle = report.data.title
  const page = report.page.replace(HEADING, (heading: string, start: string, text: string, end: string) =>
    fromHtmlText(text) === oldTitle ? start + asHtmlText(title) + end : heading,
  )
  return { ...report, data: { ...report.data, title }, page }
}

/** Fields that people name in their own words, such as "אירועי לילה" for 22:00 to 06:00. */
const SPOKEN_FREELY: ReportFilter['field'][] = ['cancelled', 'missing', 'hours', 'weekday', 'origin', 'role']

/** Whether the title, the names of the tables or the page itself may speak of a filter, as in "אירועים בכביש 40". */
export function isFilterNamed({ data, page }: Report, index: number): boolean {
  const { field, values } = data.filters[index]
  if (SPOKEN_FREELY.includes(field)) return true
  const words = [data.title, ...data.queries.map(({ label }) => label), page].join(' ')
  const shownValues = values.map((value) => filterText({ field, op: 'is', values: [value] }).split(': ')[1])
  return shownValues.some((value) => words.includes(value))
}

export const REPORT_KIND_LABELS = { table: 'טבלה', flexible: 'דוח גמיש' } as const
