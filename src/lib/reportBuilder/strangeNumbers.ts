import type { Report } from './report'
import type { PageData } from './pageData'

const numbersIn = (text: string) => (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((number) => number.replace(/,/g, ''))

/** Numbers a page may show: the system's, the dates and filters, and whatever the manager wrote. */
export function knownNumbers(report: Report, data: PageData, dates: string[]): string[] {
  const written = [report.data.title, ...dates, JSON.stringify(report.data.filters), ...report.asked]
  return [...new Set([...numbersIn(JSON.stringify(data)), ...numbersIn(written.join(' '))])]
}

/** Numbers written in the text of the page itself, outside its code, that came from nowhere the system knows. */
export function writtenNumbers(page: string, known: string[]): string[] {
  const parsed = new DOMParser().parseFromString(page, 'text/html')
  parsed.querySelectorAll('script,style').forEach((element) => element.remove())
  return [...new Set(numbersIn(parsed.body.textContent ?? ''))].filter((number) => !known.includes(number))
}
