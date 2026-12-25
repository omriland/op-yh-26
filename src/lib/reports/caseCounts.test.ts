import { describe, expect, it, vi } from 'vitest'
import { caseCountLabel, loadReportCaseCount, openingPeriodLabel } from './caseCounts'
import { REPORT_KINDS } from './registry'
import type { ReportKind, ReportTableRow } from './types'

const VIEWER = { userId: 'lead-1', isAdmin: false }
const NOW = new Date(2026, 11, 25, 9, 0)

function row(id: string, groupKey?: string): ReportTableRow {
  return { id, groupKey, values: [] }
}

function reportWith(rows: ReportTableRow[], overrides: Partial<ReportKind> = {}) {
  const load = vi.fn(async () => rows)
  const kind: ReportKind = {
    id: 'test_report',
    title: '',
    includes: '',
    audience: 'admin',
    hasDateRange: true,
    hasPeriodPicker: true,
    csvFilename: '',
    columns: [],
    caseCount: 'rows',
    load,
    ...overrides,
  }
  return { kind, load }
}

describe('reports that show a case count', () => {
  it('are open documentation, km exceptions and duplicate events only', () => {
    expect(REPORT_KINDS.filter((kind) => kind.caseCount).map((kind) => [kind.id, kind.caseCount])).toEqual([
      ['open_documentation', 'rows'],
      ['km_exceptions', 'rows'],
      ['duplicate_events', 'groups'],
    ])
  })
})

describe('loadReportCaseCount', () => {
  it('counts every row, also when several rows share a day heading', async () => {
    const { kind } = reportWith([row('a', '2026-12-20'), row('b', '2026-12-20'), row('c', '2026-12-21')])
    expect(await loadReportCaseCount(kind, VIEWER, NOW)).toBe(3)
  })

  it('counts a pair and a trio of duplicates as two cases', async () => {
    const { kind } = reportWith(
      [row('a', 'pair'), row('b', 'pair'), row('c', 'trio'), row('d', 'trio'), row('e', 'trio')],
      { caseCount: 'groups' },
    )
    expect(await loadReportCaseCount(kind, VIEWER, NOW)).toBe(2)
  })

  it('asks for the 90 days the report opens on, as the same viewer', async () => {
    const { kind, load } = reportWith([], { defaultRecentDays: 90 })
    expect(await loadReportCaseCount(kind, VIEWER, NOW)).toBe(0)
    expect(load).toHaveBeenCalledWith({ from: '2026-09-27', to: '2026-12-25', viewer: VIEWER })
  })

  it('asks for the current month when the report opens on it', async () => {
    const { kind, load } = reportWith([])
    await loadReportCaseCount(kind, VIEWER, NOW)
    expect(load).toHaveBeenCalledWith({ from: '2026-12-01', to: '2026-12-25', viewer: VIEWER })
  })

  it('passes a failed load on instead of reporting zero', async () => {
    const { kind } = reportWith([], { load: () => Promise.reject(new Error('offline')) })
    await expect(loadReportCaseCount(kind, VIEWER, NOW)).rejects.toThrow('offline')
  })
})

describe('labels', () => {
  it('words none, one and many in Hebrew', () => {
    expect(caseCountLabel(0)).toBe('אין מקרים')
    expect(caseCountLabel(1)).toBe('מקרה אחד')
    expect(caseCountLabel(12)).toBe('12 מקרים')
    expect(caseCountLabel(1234)).toBe('1,234 מקרים')
  })

  it('names the period the number covers', () => {
    expect(openingPeriodLabel({ defaultRecentDays: 90 })).toBe('ב־90 הימים האחרונים')
    expect(openingPeriodLabel({})).toBe('מתחילת החודש')
  })
})
