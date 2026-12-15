import { describe, expect, it } from 'vitest'
import {
  absenceWindow,
  parseAbsences,
  parseEnvelope,
  parseVolunteers,
} from '../../supabase/functions/_shared/volunteerSystemApi'

function fakeVolunteer(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    callsign: 'A100',
    old_callsigns: [],
    first_name: 'Dana',
    last_name: 'Test',
    name: 'Dana Test',
    status: 'עצמאי',
    phone: '0500000001',
    address: 'Nowhere 1',
    armed: false,
    shifts_only: false,
    achmas: false,
    pikud: 'north',
    ...overrides,
  }
}

describe('parseEnvelope', () => {
  it('returns the data of an ok:true envelope', () => {
    const result = parseEnvelope({ ok: true, data: [1, 2] })
    expect(result).toEqual({ ok: true, data: [1, 2] })
  })

  it('returns an error for ok:false, so a function that writes on error fails', () => {
    const result = parseEnvelope({ ok: false, error: 'bad key' })
    expect(result.ok).toBe(false)
  })

  it('returns an error when the body is not an object or has no ok flag', () => {
    expect(parseEnvelope(null).ok).toBe(false)
    expect(parseEnvelope('<html>').ok).toBe(false)
    expect(parseEnvelope({ data: [] }).ok).toBe(false)
  })
})

describe('parseVolunteers', () => {
  it('rejects data that is not an array', () => {
    expect(parseVolunteers({ rows: [] }).ok).toBe(false)
    expect(parseVolunteers('x').ok).toBe(false)
    expect(parseVolunteers(null).ok).toBe(false)
  })

  it('skips a record with no callsign and keeps the others', () => {
    const result = parseVolunteers([
      fakeVolunteer({ callsign: 'A100' }),
      fakeVolunteer({ id: 2, callsign: '' }),
      fakeVolunteer({ id: 3, callsign: '   ' }),
      fakeVolunteer({ id: 4, callsign: undefined }),
      fakeVolunteer({ id: 5, callsign: 'A500' }),
    ])
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.volunteers.map((volunteer) => volunteer.callsign)).toEqual(['A100', 'A500'])
    expect(result.skippedCount).toBe(3)
  })

  it('counts skipped records that name a callsign apart from those that do not', () => {
    const result = parseAbsences([
      { id: 1, callsign: 'A100', from: '2026-12-20', to: '2026-12-25' },
      { id: 2, callsign: '', from: '2026-12-20', to: '2026-12-25' },
      { id: 3, callsign: '  ', from: 'not a date', to: '2026-12-25' },
      { id: 4, callsign: 'A100', from: 'not a date', to: '2026-12-25' },
      { callsign: 'A200', from: '2026-12-20', to: '2026-12-25' },
      { id: 6, callsign: 'A300', from: '2026-12-25', to: '2026-12-20' },
      'garbage',
    ])
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.skippedCount).toBe(6)
    expect(result.skippedWithCallsignCount).toBe(3)
  })

  it('skips a record that is not an object', () => {
    const result = parseVolunteers([null, 7, 'x', fakeVolunteer()])
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.volunteers).toHaveLength(1)
    expect(result.skippedCount).toBe(3)
  })

  it('trims callsign and old_callsigns', () => {
    const result = parseVolunteers([
      fakeVolunteer({ callsign: '  A100 ', old_callsigns: [' B7', 'C8  ', '  '] }),
    ])
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.volunteers[0].callsign).toBe('A100')
    expect(result.volunteers[0].oldCallsigns).toEqual(['B7', 'C8'])
  })

  it('treats a missing old_callsigns as an empty list', () => {
    const result = parseVolunteers([fakeVolunteer({ old_callsigns: undefined })])
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.volunteers[0].oldCallsigns).toEqual([])
  })

  it('reads status, phone and the shifts_only flag', () => {
    const result = parseVolunteers([fakeVolunteer({ status: 'חניכה בסיסית', shifts_only: true })])
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.volunteers[0]).toMatchObject({
      status: 'חניכה בסיסית',
      shiftsOnly: true,
      phone: '0500000001',
    })
  })
})

describe('parseAbsences', () => {
  it('rejects data that is not an array', () => {
    expect(parseAbsences({}).ok).toBe(false)
  })

  it('skips a record with no callsign or a bad date and keeps the others', () => {
    const result = parseAbsences([
      { id: 1, callsign: 'A100', from: '2026-12-20', to: '2026-12-25' },
      { id: 2, callsign: '', from: '2026-12-20', to: '2026-12-25' },
      { id: 3, callsign: 'A100', from: 'not a date', to: '2026-12-25' },
      { id: 4, callsign: 'A100', from: '2026-12-20', to: null },
      { id: 5, callsign: 'A500', from: '2027-01-01', to: '2027-01-02' },
    ])
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.absences.map((absence) => absence.id)).toEqual(['1', '5'])
    expect(result.skippedCount).toBe(3)
  })

  it('skips an absence that ends before it starts', () => {
    const result = parseAbsences([{ id: 1, callsign: 'A100', from: '2026-12-25', to: '2026-12-20' }])
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.absences).toEqual([])
  })

  it('trims the callsign and keeps the inclusive dates as given', () => {
    const result = parseAbsences([{ id: 9, callsign: ' A100 ', from: '2026-12-20', to: '2026-12-25' }])
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.absences[0]).toEqual({
      id: '9',
      callsign: 'A100',
      from: '2026-12-20',
      to: '2026-12-25',
    })
  })
})

describe('absenceWindow', () => {
  it('runs from 7 days before today to 6 months after today', () => {
    expect(absenceWindow('2026-12-15')).toEqual({ from: '2026-12-08', to: '2027-06-15' })
  })

  it('crosses a month boundary backwards', () => {
    expect(absenceWindow('2026-12-03').from).toBe('2026-11-26')
  })
})
