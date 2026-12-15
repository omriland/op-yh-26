import { describe, expect, it } from 'vitest'
import {
  describeAvailabilitySource,
  onlyThisAbsenceNote,
  type OwnAbsence,
  type SourceProfile,
} from './availabilitySource'

const TODAY = '2026-12-20'

function profile(overrides: Partial<SourceProfile> = {}): SourceProfile {
  return {
    volunteer_system_callsign: 'alef-100',
    availability: 'unavailable',
    available_from: '2027-01-09',
    availability_override_at: null,
    ...overrides,
  }
}

function absence(id: string, starts_on: string, ends_on: string): OwnAbsence {
  return { id, starts_on, ends_on }
}

describe('describeAvailabilitySource', () => {
  it('shows the last absence day, not the return date, for a linked unavailable person', () => {
    expect(describeAvailabilitySource(profile(), [], TODAY)).toBe(
      'לא זמין לפי מערכת המתנדבים עד 08.01.2027',
    )
  })

  it('says only "by the volunteer system" for a linked available person', () => {
    const linkedAvailable = profile({ availability: 'available', available_from: null })
    expect(describeAvailabilitySource(linkedAvailable, [], TODAY)).toBe('לפי מערכת המתנדבים')
  })

  it('shows no source line for a profile that is not linked', () => {
    const unlinked = profile({ volunteer_system_callsign: null })
    expect(describeAvailabilitySource(unlinked, [], TODAY)).toBeNull()
  })

  it('names a manual change when an override is recorded', () => {
    const overridden = profile({
      availability: 'available',
      available_from: null,
      availability_override_at: '2026-12-19T08:00:00Z',
    })
    const line = describeAvailabilitySource(overridden, [absence('a1', '2026-12-15', '2026-12-25')], TODAY)
    expect(line).toContain('שינוי ידני')
    expect(line).not.toContain('לפי מערכת המתנדבים')
  })

  it('shows no end date for "not available" without a return date, even during an absence', () => {
    const openEnded = profile({
      availability: 'unavailable',
      available_from: null,
      availability_override_at: '2026-12-19T08:00:00Z',
    })
    const line = describeAvailabilitySource(openEnded, [absence('a1', '2026-12-15', '2027-01-08')], TODAY)
    expect(line).toBe('שינוי ידני')
  })
})

describe('onlyThisAbsenceNote', () => {
  it('tells the person the change applies only to the current absence', () => {
    const note = onlyThisAbsenceNote([absence('now', '2026-12-18', '2027-01-08')], TODAY)
    expect(note).toContain('רק על ההיעדרות הנוכחית')
    expect(note).toContain('08.01.2027')
  })

  it('names the end of the covering absence, not of a back-to-back one that follows', () => {
    const absences = [absence('first', '2026-12-18', '2026-12-22'), absence('second', '2026-12-23', '2027-01-08')]
    const note = onlyThisAbsenceNote(absences, TODAY)
    expect(note).toContain('22.12.2026')
    expect(note).not.toContain('08.01.2027')
  })

  it('gives no note when no absence covers today', () => {
    expect(onlyThisAbsenceNote([absence('future', '2026-12-25', '2026-12-30')], TODAY)).toBeNull()
    expect(onlyThisAbsenceNote([], TODAY)).toBeNull()
  })
})
