import { toCsv } from '../reports/csv'
import type { QueryData } from './pageData'

const asCell = (value: string | number) => {
  const text = String(value)
  // A sheet runs a text that begins like this as a formula.
  return typeof value === 'string' && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
}

/** One query as a table with its headings, the same numbers as on screen. */
export function queryCsv(data: QueryData): string {
  if (data.kind === 'total') {
    const measures = Object.keys(data.values)
    return toCsv(measures.map((measure) => data.names[measure]), [measures.map((measure) => asCell(data.values[measure]))])
  }
  if (data.kind === 'list') return toCsv(data.names, data.rows.map((row) => row.values.map(asCell)))
  const headings = [data.by, ...(data.series.length > 0 ? data.series : data.names)]
  return toCsv(headings.map(asCell), data.rows.map((row) => [asCell(row.label), ...(row.parts ?? row.values).map(asCell)]))
}
