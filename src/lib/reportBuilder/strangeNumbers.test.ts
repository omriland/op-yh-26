import { describe, expect, it } from 'vitest'
import type { PageData } from './pageData'
import type { Report } from './report'
import { knownNumbers } from './strangeNumbers'

const report: Report = {
  data: { kind: 'flexible', title: '40 ימים', filters: [{ field: 'road', op: 'is', values: ['531'] }], queries: [] },
  page: '<p>9999</p>',
  asked: ['יעד של 1,200 אירועים'],
}
const data: PageData = { sum: { kind: 'total', label: 'סיכום', names: { events: 'אירועים' }, values: { events: 87 }, previous: { events: 7.5 }, previousText: '' } }

describe('knownNumbers', () => {
  it('knows the numbers of the system, the title, the filters, the dates and what the manager wrote', () => {
    const known = knownNumbers(report, data, ['2026-12-28'])
    for (const number of ['87', '7.5', '40', '531', '1200', '2026', '28']) expect(known).toContain(number)
  })
  it('does not take a number from the page Claude wrote', () => {
    expect(knownNumbers(report, data, [])).not.toContain('9999')
  })
  it('knows how many rows a query asked for', () => {
    const top50: Report = { ...report, data: { ...report.data, queries: [{ id: 'q', label: '', filters: [], measures: ['events'], by: 'lead', limit: 50 }] } }
    expect(knownNumbers(top50, data, [])).toContain('50')
  })
})
