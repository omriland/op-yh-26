import { beforeEach, describe, expect, it, vi } from 'vitest'

const supabaseMock = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }))
vi.mock('../supabase', () => ({ supabase: supabaseMock }))

import {
  loadActivitySummary,
  sortSummaryRows,
  summaryLabelText,
  withGroupCallsigns,
  summaryColumns,
  summaryCsv,
  summaryRowsToTable,
  summaryTotals,
  type SummaryRpcRow,
} from './summaryReport'

const road1: SummaryRpcRow = {
  group_id: 'r1',
  group_label: 'כביש 1',
  event_count: 9,
  shift_count: 0,
  km_total: 120.5,
  last_activity: '2026-11-02',
}
const road2: SummaryRpcRow = {
  group_id: 'r2',
  group_label: 'כביש 6',
  event_count: 10,
  shift_count: 0,
  km_total: 8,
  last_activity: '2026-11-20',
}
const unnamed: SummaryRpcRow = {
  group_id: 'none',
  group_label: '',
  event_count: 2,
  shift_count: 0,
  km_total: 0,
  last_activity: '2026-10-01',
}

describe('summaryColumns', () => {
  it('shows the shift count column only when grouping by volunteer', () => {
    const headers = (group: Parameters<typeof summaryColumns>[0]) =>
      summaryColumns(group).map((column) => column.id)
    expect(headers('responder')).toContain('shifts')
    for (const group of ['road', 'district', 'event_type', 'shift_lead'] as const) {
      expect(headers(group)).not.toContain('shifts')
    }
  })

  it('shows km only for volunteers and event types', () => {
    expect(summaryColumns('road').map((column) => column.id)).toEqual(['label', 'events', 'last_activity'])
    expect(summaryColumns('district').map((column) => column.id)).not.toContain('km')
    expect(summaryColumns('shift_lead').map((column) => column.id)).not.toContain('km')
    expect(summaryColumns('responder').map((column) => column.id)).toContain('km')
    expect(summaryColumns('event_type').map((column) => column.id)).toContain('km')
  })

  it('adds a monthly average for shift leads only when the range is longer than two months', () => {
    const threeMonths = { from: '2026-08-01', to: '2026-10-31' }
    const twoMonths = { from: '2026-09-01', to: '2026-10-31' }
    const ids = (group: Parameters<typeof summaryColumns>[0], range: { from: string; to: string }) =>
      summaryColumns(group, range).map((column) => column.id)
    expect(ids('shift_lead', threeMonths)).toEqual(['label', 'events', 'monthly_average', 'last_activity'])
    expect(ids('shift_lead', twoMonths)).not.toContain('monthly_average')
    expect(ids('responder', threeMonths)).not.toContain('monthly_average')
  })
})

describe('summaryRowsToTable', () => {
  it('maps a road row to label, count and date, without km', () => {
    const [row] = summaryRowsToTable([road1], 'road')
    expect(row.id).toBe('r1')
    expect(row.values).toEqual(['כביש 1', '9', '02.11.2026'])
  })

  it('divides a shift lead\'s events by the months in the range', () => {
    const lead = { ...road1, event_count: 30 }
    const [row] = summaryRowsToTable([lead], 'shift_lead', { from: '2026-08-01', to: '2026-10-31' })
    expect(row.values[2]).toBe('10')
  })

  it.each([
    ['road', 'כביש'],
    ['responder', 'מתנדב'],
    ['district', 'שלוחה'],
    ['event_type', 'סוג אירוע'],
    ['shift_lead', 'אחמ״ש'],
  ] as const)('maps every value for the %s grouping', (group, labelHeader) => {
    const withShifts = { ...road1, shift_count: 4 }
    const columns = summaryColumns(group)
    const [row] = summaryRowsToTable([withShifts], group)
    expect(columns[0].header).toBe(labelHeader)
    const expectedValues =
      group === 'responder'
        ? ['כביש 1', '9', '4', '120.5', '02.11.2026']
        : group === 'event_type'
          ? ['כביש 1', '9', '120.5', '02.11.2026']
          : ['כביש 1', '9', '02.11.2026']
    expect(row.values).toEqual(expectedValues)
    expect(row.values).toHaveLength(columns.length)
  })

  it('uses a dash for an empty label', () => {
    const [row] = summaryRowsToTable([unnamed], 'road')
    expect(row.values[0]).toBe('—')
  })

  it('adds the shift count value for volunteers', () => {
    const volunteer = { ...road1, shift_count: 4 }
    const [row] = summaryRowsToTable([volunteer], 'responder')
    expect(row.values).toHaveLength(5)
    expect(row.values[2]).toBe('4')
  })

  it('keeps the group id so the row can open its events', () => {
    const [row] = summaryRowsToTable([road2], 'district')
    expect(row.searchText).toContain('כביש 6')
    expect(row.id).toBe('r2')
  })
})

describe('summaryTotals', () => {
  it('sums events, shifts and km once per row', () => {
    const volunteers = [
      { ...road1, shift_count: 3 },
      { ...road2, shift_count: 5 },
    ]
    expect(summaryTotals(volunteers)).toEqual({ events: 19, shifts: 8, km: 128.5 })
  })

  it('is zero for no rows', () => {
    expect(summaryTotals([])).toEqual({ events: 0, shifts: 0, km: 0 })
  })
})

describe('sortSummaryRows', () => {
  it('sorts numbers numerically, not as text', () => {
    const sorted = sortSummaryRows([road1, road2], 'events', 'asc')
    expect(sorted.map((row) => row.group_id)).toEqual(['r1', 'r2'])
    const desc = sortSummaryRows([road1, road2], 'events', 'desc')
    expect(desc.map((row) => row.group_id)).toEqual(['r2', 'r1'])
  })

  it('sorts km numerically', () => {
    const sorted = sortSummaryRows([road1, road2], 'km', 'asc')
    expect(sorted.map((row) => row.group_id)).toEqual(['r2', 'r1'])
  })

  it('sorts by last activity date', () => {
    const sorted = sortSummaryRows([road2, road1], 'last_activity', 'asc')
    expect(sorted.map((row) => row.group_id)).toEqual(['r1', 'r2'])
  })

  it('does not change the input array', () => {
    const input = [road2, road1]
    sortSummaryRows(input, 'events', 'asc')
    expect(input.map((row) => row.group_id)).toEqual(['r2', 'r1'])
  })
})

describe('summaryCsv', () => {
  it('includes the totals line exactly once, after the data rows', () => {
    const csv = summaryCsv('road', [road1, road2])
    const lines = csv.split('\r\n')
    expect(lines).toHaveLength(4)
    expect(lines[0]).toBe('כביש,אירועים,פעילות אחרונה')
    expect(lines.filter((line) => line.startsWith('סה״כ'))).toHaveLength(1)
    expect(lines[3].startsWith('סה״כ')).toBe(true)
    expect(lines[3]).toBe('סה״כ,19,')
  })

  it('puts the shift sum in the totals line for volunteers', () => {
    const volunteers = [
      { ...road1, shift_count: 3 },
      { ...road2, shift_count: 5 },
    ]
    const lines = summaryCsv('responder', volunteers).split('\r\n')
    expect(lines[0]).toBe('מתנדב,אירועים,משמרות,ק״מ,פעילות אחרונה')
    expect(lines[3]).toBe('סה״כ,19,8,128.5,')
  })

  it('has the shifts header only for volunteers', () => {
    const volunteer = summaryCsv('responder', [{ ...road1, shift_count: 2 }])
    const road = summaryCsv('road', [road1])
    expect(volunteer.split('\r\n')[0].split(',')).toHaveLength(5)
    expect(road.split('\r\n')[0].split(',')).toHaveLength(3)
  })
})

const person: SummaryRpcRow = {
  group_id: 'p1',
  group_label: 'ישראל ישראלי',
  event_count: 3,
  shift_count: 1,
  km_total: 5,
  last_activity: '2026-11-02',
  group_callsign: '123',
}

describe('callsign next to the name', () => {
  it.each(['responder', 'shift_lead'] as const)('shows name and callsign when grouped by %s', (group) => {
    const [row] = summaryRowsToTable([person], group)
    expect(row.values[0]).toBe('ישראל ישראלי · 123')
  })

  it('shows only the name when the person has no callsign', () => {
    const [row] = summaryRowsToTable([{ ...person, group_callsign: null }], 'responder')
    expect(row.values[0]).toBe('ישראל ישראלי')
  })

  it('shows a dash when there is no name and no callsign', () => {
    expect(summaryLabelText({ ...unnamed }, 'responder')).toBe('—')
    const [row] = summaryRowsToTable([unnamed], 'responder')
    expect(row.values[0]).toBe('—')
  })

  it.each(['road', 'district', 'event_type'] as const)('leaves the %s grouping unchanged', (group) => {
    const [withCallsign] = summaryRowsToTable([person], group)
    const [without] = summaryRowsToTable([{ ...person, group_callsign: undefined }], group)
    expect(withCallsign.values[0]).toBe('ישראל ישראלי')
    expect(withCallsign.values).toEqual(without.values)
  })

  it('puts name and callsign in the first CSV column, header and totals unchanged', () => {
    const lines = summaryCsv('responder', [person]).split('\r\n')
    expect(lines[0]).toBe('מתנדב,אירועים,משמרות,ק״מ,פעילות אחרונה')
    expect(lines[1].startsWith('ישראל ישראלי · 123,')).toBe(true)
    expect(lines[2]).toBe('סה״כ,3,1,5,')
  })

  it('finds a person row by callsign in the search text', () => {
    const [row] = summaryRowsToTable([person], 'responder')
    expect(row.searchText).toContain('123')
    expect(row.searchText).toContain('ישראל ישראלי')
  })

  it('still sorts by name, not by the combined text', () => {
    const alef = { ...person, group_id: 'a', group_label: 'אבי', group_callsign: '999' }
    const bet = { ...person, group_id: 'b', group_label: 'בני', group_callsign: '100' }
    const sorted = sortSummaryRows([bet, alef], 'label', 'asc')
    expect(sorted.map((row) => row.group_id)).toEqual(['a', 'b'])
  })
})

describe('withGroupCallsigns', () => {
  const callsigns = new Map([['p1', '123']])
  const plain: SummaryRpcRow = { ...person, group_callsign: undefined }

  it.each(['responder', 'shift_lead'] as const)('adds callsigns by group id for %s', (group) => {
    const [row] = withGroupCallsigns([plain, { ...plain, group_id: 'p2' }], group, callsigns)
    expect(row.group_callsign).toBe('123')
    const rows = withGroupCallsigns([plain, { ...plain, group_id: 'p2' }], group, callsigns)
    expect(rows[1].group_callsign ?? null).toBeNull()
  })

  it.each(['road', 'district', 'event_type'] as const)('returns %s rows unchanged', (group) => {
    const rows = [plain]
    expect(withGroupCallsigns(rows, group, callsigns)).toEqual(rows)
    expect(withGroupCallsigns(rows, group, callsigns)[0].group_callsign).toBeUndefined()
  })

  it('does not change the input rows', () => {
    withGroupCallsigns([plain], 'responder', callsigns)
    expect(plain.group_callsign).toBeUndefined()
  })
})

describe('loadActivitySummary', () => {
  const rpcRow: SummaryRpcRow = { ...person, group_callsign: undefined }
  const selectProfiles = (result: unknown) => ({ select: vi.fn().mockResolvedValue(result) })

  beforeEach(() => {
    supabaseMock.rpc.mockReset()
    supabaseMock.from.mockReset()
    supabaseMock.rpc.mockResolvedValue({ data: [rpcRow], error: null })
  })

  it('adds callsigns from profiles for the volunteer grouping', async () => {
    supabaseMock.from.mockReturnValue(
      selectProfiles({ data: [{ id: 'p1', callsign: '123' }], error: null }),
    )
    const rows = await loadActivitySummary('2026-11-01', '2026-11-30', 'responder')
    expect(supabaseMock.from).toHaveBeenCalledWith('profiles')
    expect(rows[0].group_callsign).toBe('123')
  })

  it('does not read profiles for a road grouping', async () => {
    const rows = await loadActivitySummary('2026-11-01', '2026-11-30', 'road')
    expect(supabaseMock.from).not.toHaveBeenCalled()
    expect(rows).toEqual([rpcRow])
  })

  it('returns the names only when the profiles read fails', async () => {
    supabaseMock.from.mockReturnValue(selectProfiles({ data: null, error: { message: 'denied' } }))
    const rows = await loadActivitySummary('2026-11-01', '2026-11-30', 'shift_lead')
    expect(rows).toEqual([rpcRow])
  })
})
