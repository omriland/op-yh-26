import { describe, expect, it } from 'vitest'
import {
  CREW_EDIT_LIMIT_DAYS,
  SHIFT_CREW_EDIT_EXPIRED_MESSAGE,
  crewEditExpired,
} from './shiftCrewEditLimit'

const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000

describe('crewEditExpired for a shift with hours', () => {
  const endsAt = '2026-11-01T20:00:00Z'
  const shift = { shift_date: '2026-11-01', ends_at: endsAt }
  const endMs = new Date(endsAt).getTime()

  it('is not expired one millisecond before 30 days after the end', () => {
    expect(crewEditExpired(shift, new Date(endMs + 30 * DAY_MS - 1))).toBe(false)
  })

  it('is expired exactly 30 days after the end', () => {
    expect(crewEditExpired(shift, new Date(endMs + 30 * DAY_MS))).toBe(true)
  })

  it('is not expired 49 hours after the end, so the 48 hour display rule does not leak in', () => {
    expect(crewEditExpired(shift, new Date(endMs + 49 * HOUR_MS))).toBe(false)
  })

  it('is not expired during the shift', () => {
    expect(crewEditExpired(shift, new Date(endMs - HOUR_MS))).toBe(false)
  })
})

describe('crewEditExpired for a shift without hours', () => {
  const shift = { shift_date: '2026-11-01', ends_at: null }

  it('is not expired on the last allowed day, 30 days after the shift date', () => {
    expect(crewEditExpired(shift, new Date('2026-12-01T12:00:00Z'))).toBe(false)
  })

  it('is expired the day after the last allowed day', () => {
    expect(crewEditExpired(shift, new Date('2026-12-02T12:00:00Z'))).toBe(true)
  })

  it('uses the Jerusalem date, not the UTC date', () => {
    expect(crewEditExpired(shift, new Date('2026-12-01T22:30:00Z'))).toBe(true)
  })
})

describe('the 30-day constants', () => {
  it('uses 30 days', () => {
    expect(CREW_EDIT_LIMIT_DAYS).toBe(30)
  })

  it('has the exact message', () => {
    expect(SHIFT_CREW_EDIT_EXPIRED_MESSAGE).toBe(
      'לא ניתן לערוך משמרת זו היות ובוצעה לפני למעלה מ-30 יום',
    )
  })
})
