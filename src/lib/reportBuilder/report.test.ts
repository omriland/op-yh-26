import { describe, expect, it } from 'vitest'
import { isFilterNamed } from './report'
import type { Report } from './report'

const report = (title: string, label: string, page: string): Report => ({
  data: {
    kind: 'flexible',
    title,
    filters: [{ field: 'district', op: 'is', values: ['צפון'] }, { field: 'weekday', op: 'is', values: ['5', '6'] }, { field: 'shift_kind', op: 'is', values: ['morning'] }],
    queries: [{ id: 'q', label, filters: [], measures: ['events'] }],
  },
  page,
  asked: [],
})

describe('isFilterNamed', () => {
  it('finds the value in the title, in the name of a table and in the page', () => {
    expect(isFilterNamed(report('אירועים בצפון', '', ''), 0)).toBe(true)
    expect(isFilterNamed(report('', 'שלוחת צפון', ''), 0)).toBe(true)
    expect(isFilterNamed(report('', '', '<h1>צפון</h1>'), 0)).toBe(true)
  })
  it('looks for the value as a person reads it, and only for the filter that was asked about', () => {
    // The filter holds "morning".
    expect(isFilterNamed(report('משמרות בוקר', '', ''), 2)).toBe(true)
    expect(isFilterNamed(report('משמרות בוקר', '', ''), 0)).toBe(false)
  })
  it('takes for granted that days and hours are named, because a weekend is not written as two days', () => {
    expect(isFilterNamed(report('סוף השבוע', '', ''), 1)).toBe(true)
  })
})
