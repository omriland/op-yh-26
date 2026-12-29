import type { Report } from './report'
import type { PageData } from './pageData'

export const numbersIn = (text: string) => (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((number) => number.replace(/,/g, ''))
export const isNumberText = (text: string) => /^\d[\d,]*(?:\.\d+)?$/.test(text)

/** Small numbers are left out, as in pageRuntime.js: days, hours and headings such as "10 המובילים". */
const LARGEST_SMALL_NUMBER = 31

/** Numbers a page may show: the system's, the dates and filters, and whatever the manager wrote. */
export function knownNumbers(report: Report, data: PageData, dates: string[]): string[] {
  const written = [report.data.title, ...dates, JSON.stringify(report.data.filters), ...report.data.queries.map(({ limit }) => String(limit ?? '')), ...report.asked]
  return [...new Set([...numbersIn(JSON.stringify(data)), ...numbersIn(written.join(' '))])]
}

/** Numbers written in the text of the page itself, outside its code, that came from nowhere the system knows. */
export function writtenNumbers(page: string, known: string[]): string[] {
  const parsed = new DOMParser().parseFromString(page, 'text/html')
  parsed.querySelectorAll('script,style').forEach((element) => element.remove())
  return [...new Set(numbersIn(parsed.body.textContent ?? ''))].filter((number) => Number(number) > LARGEST_SMALL_NUMBER && !known.includes(number))
}
