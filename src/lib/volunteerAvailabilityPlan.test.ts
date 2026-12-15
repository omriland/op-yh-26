import { describe, expect, it } from 'vitest'
import {
  desiredAvailability,
  isOverrideActive,
  jerusalemToday,
  mergeAbsences,
} from '../../supabase/functions/_shared/volunteerAvailabilityPlan'

const TODAY = '2026-12-15'

function overrideProfile(overrides: Record<string, unknown> = {}) {
  return {
    availability: 'available' as 'available' | 'unavailable',
    availableFrom: null as string | null,
    overrideAt: '2026-12-10T08:00:00Z' as string | null,
    overrideAbsenceIds: [] as string[],
    ...overrides,
  }
}

describe('mergeAbsences', () => {
  it('merges overlapping absences into one interval', () => {
    const merged = mergeAbsences([
      { from: '2026-12-10', to: '2026-12-16' },
      { from: '2026-12-14', to: '2026-12-20' },
    ])
    expect(merged).toEqual([{ from: '2026-12-10', to: '2026-12-20' }])
  })

  it('merges back-to-back absences (next day) into one interval', () => {
    const merged = mergeAbsences([
      { from: '2026-12-10', to: '2026-12-12' },
      { from: '2026-12-13', to: '2026-12-15' },
    ])
    expect(merged).toEqual([{ from: '2026-12-10', to: '2026-12-15' }])
  })

  it('keeps two intervals when one day is free between them', () => {
    const merged = mergeAbsences([
      { from: '2026-12-10', to: '2026-12-12' },
      { from: '2026-12-14', to: '2026-12-15' },
    ])
    expect(merged).toEqual([
      { from: '2026-12-10', to: '2026-12-12' },
      { from: '2026-12-14', to: '2026-12-15' },
    ])
  })

  it('sorts unordered input and absorbs a contained absence', () => {
    const merged = mergeAbsences([
      { from: '2026-12-20', to: '2026-12-22' },
      { from: '2026-12-01', to: '2026-12-30' },
      { from: '2026-12-05', to: '2026-12-06' },
    ])
    expect(merged).toEqual([{ from: '2026-12-01', to: '2026-12-30' }])
  })

  it('merges across a month and year boundary', () => {
    const merged = mergeAbsences([
      { from: '2026-12-28', to: '2026-12-31' },
      { from: '2027-01-01', to: '2027-01-03' },
    ])
    expect(merged).toEqual([{ from: '2026-12-28', to: '2027-01-03' }])
  })

  it('returns an empty list for no absences', () => {
    expect(mergeAbsences([])).toEqual([])
  })
})

describe('desiredAvailability', () => {
  it('gives available when there is no interval', () => {
    expect(desiredAvailability([], TODAY)).toEqual({ availability: 'available', availableFrom: null })
  })

  it('gives unavailable until the day after the end when an interval covers today', () => {
    const intervals = [{ from: '2026-12-10', to: '2026-12-20' }]
    expect(desiredAvailability(intervals, TODAY)).toEqual({
      availability: 'unavailable',
      availableFrom: '2026-12-21',
    })
  })

  it('covers today on the first day and on the last day of the interval', () => {
    expect(desiredAvailability([{ from: TODAY, to: '2026-12-16' }], TODAY).availability).toBe('unavailable')
    expect(desiredAvailability([{ from: '2026-12-10', to: TODAY }], TODAY)).toEqual({
      availability: 'unavailable',
      availableFrom: '2026-12-16',
    })
  })

  it('gives available for an absence that ended yesterday', () => {
    const intervals = [{ from: '2026-12-10', to: '2026-12-14' }]
    expect(desiredAvailability(intervals, TODAY)).toEqual({ availability: 'available', availableFrom: null })
  })

  it('gives available for an absence that starts tomorrow', () => {
    const intervals = [{ from: '2026-12-16', to: '2026-12-20' }]
    expect(desiredAvailability(intervals, TODAY).availability).toBe('available')
  })

  it('rolls the return date over a month boundary', () => {
    const intervals = [{ from: '2026-12-30', to: '2026-12-31' }]
    expect(desiredAvailability(intervals, '2026-12-31').availableFrom).toBe('2027-01-01')
  })

  it('uses the end of the merged interval, not of the first absence', () => {
    const intervals = mergeAbsences([
      { from: '2026-12-10', to: '2026-12-16' },
      { from: '2026-12-17', to: '2026-12-25' },
    ])
    expect(desiredAvailability(intervals, TODAY).availableFrom).toBe('2026-12-26')
  })
})

describe('isOverrideActive', () => {
  it('is false when the profile has no override', () => {
    const profile = overrideProfile({ overrideAt: null })
    expect(isOverrideActive(profile, [], TODAY)).toBe(false)
  })

  it('holds "not available until D" before D', () => {
    const profile = overrideProfile({ availability: 'unavailable', availableFrom: '2026-12-20' })
    expect(isOverrideActive(profile, [], TODAY)).toBe(true)
    expect(isOverrideActive(profile, [], '2026-12-19')).toBe(true)
  })

  it('stops holding "not available until D" on D', () => {
    const profile = overrideProfile({ availability: 'unavailable', availableFrom: '2026-12-20' })
    expect(isOverrideActive(profile, [], '2026-12-20')).toBe(false)
  })

  it('stops holding "not available until D" after D', () => {
    const profile = overrideProfile({ availability: 'unavailable', availableFrom: '2026-12-20' })
    expect(isOverrideActive(profile, [], '2026-12-25')).toBe(false)
  })

  it('holds "not available" with no return date until the person changes it', () => {
    const profile = overrideProfile({ availability: 'unavailable', availableFrom: null })
    expect(isOverrideActive(profile, [], '2027-06-01')).toBe(true)
  })

  it('holds "available" set during absence A while A covers today', () => {
    const profile = overrideProfile({ overrideAbsenceIds: ['A'] })
    const absences = [{ id: 'A', from: '2026-12-10', to: '2026-12-20' }]
    expect(isOverrideActive(profile, absences, TODAY)).toBe(true)
  })

  it('holds on the last day of A and ends the day after', () => {
    const profile = overrideProfile({ overrideAbsenceIds: ['A'] })
    const absences = [{ id: 'A', from: '2026-12-10', to: '2026-12-20' }]
    expect(isOverrideActive(profile, absences, '2026-12-20')).toBe(true)
    expect(isOverrideActive(profile, absences, '2026-12-21')).toBe(false)
  })

  it('extends the override when A is extended', () => {
    const profile = overrideProfile({ overrideAbsenceIds: ['A'] })
    const extended = [{ id: 'A', from: '2026-12-10', to: '2027-01-05' }]
    expect(isOverrideActive(profile, extended, '2026-12-28')).toBe(true)
  })

  it('ends the override when A is deleted', () => {
    const profile = overrideProfile({ overrideAbsenceIds: ['A'] })
    expect(isOverrideActive(profile, [], TODAY)).toBe(false)
  })

  it('ends the override when A is shortened to before today', () => {
    const profile = overrideProfile({ overrideAbsenceIds: ['A'] })
    const shortened = [{ id: 'A', from: '2026-12-10', to: '2026-12-14' }]
    expect(isOverrideActive(profile, shortened, TODAY)).toBe(false)
  })

  it('does not let a different absence B hold the override tied to A', () => {
    const profile = overrideProfile({ overrideAbsenceIds: ['A'] })
    const absences = [
      { id: 'A', from: '2026-12-10', to: '2026-12-14' },
      { id: 'B', from: TODAY, to: '2026-12-20' },
    ]
    expect(isOverrideActive(profile, absences, TODAY)).toBe(false)
  })

  it('lets B right after A apply on B first day, with desired availability unavailable', () => {
    const profile = overrideProfile({ overrideAbsenceIds: ['A'] })
    const absences = [
      { id: 'A', from: '2026-12-10', to: '2026-12-14' },
      { id: 'B', from: TODAY, to: '2026-12-20' },
    ]
    expect(isOverrideActive(profile, absences, TODAY)).toBe(false)
    const intervals = mergeAbsences(absences)
    expect(desiredAvailability(intervals, TODAY).availability).toBe('unavailable')
  })

  it('holds a return-early override until A ends', () => {
    const profile = overrideProfile({
      availability: 'unavailable',
      availableFrom: '2026-12-12',
      overrideAbsenceIds: ['A'],
    })
    const absences = [{ id: 'A', from: '2026-12-10', to: '2026-12-20' }]
    expect(isOverrideActive(profile, absences, '2026-12-13')).toBe(true)
    expect(isOverrideActive(profile, absences, '2026-12-20')).toBe(true)
  })

  it('releases a return-early override after A ends', () => {
    const profile = overrideProfile({
      availability: 'unavailable',
      availableFrom: '2026-12-12',
      overrideAbsenceIds: ['A'],
    })
    const absences = [{ id: 'A', from: '2026-12-10', to: '2026-12-20' }]
    expect(isOverrideActive(profile, absences, '2026-12-21')).toBe(false)
  })

  it('does not hold "available" set when no absence covered the day', () => {
    const profile = overrideProfile({ overrideAbsenceIds: [] })
    const futureAbsence = [{ id: 'F', from: '2026-12-18', to: '2026-12-22' }]
    expect(isOverrideActive(profile, futureAbsence, TODAY)).toBe(false)
    expect(isOverrideActive(profile, futureAbsence, '2026-12-18')).toBe(false)
  })

  it('treats a missing id list like an empty one', () => {
    const profile = overrideProfile({ overrideAbsenceIds: null })
    expect(isOverrideActive(profile, [], TODAY)).toBe(false)
  })
})

describe('jerusalemToday', () => {
  it('uses the Jerusalem date, not the UTC date, at 23:30 UTC the day before (winter)', () => {
    expect(jerusalemToday(new Date('2026-12-14T23:30:00Z'))).toBe('2026-12-15')
  })

  it('uses the Jerusalem date at 21:30 UTC the day before (summer time)', () => {
    expect(jerusalemToday(new Date('2026-07-14T21:30:00Z'))).toBe('2026-07-15')
  })

  it('keeps the same date at 21:30 UTC in winter', () => {
    expect(jerusalemToday(new Date('2026-12-14T21:30:00Z'))).toBe('2026-12-14')
  })
})
