import { describe, expect, it } from 'vitest'
import {
  canCreateShiftEvent,
  crewCanEdit,
  isShiftEventWindowOpen,
  rangesOverlap,
  shiftWindowPhase,
} from './shiftWindow'
import { defaultShiftHours } from './shifts'

const LIVE_SHIFT = {
  starts_at: '2026-11-22T07:00:00.000Z',
  ends_at: '2026-11-22T15:00:00.000Z',
}
const HOUR_MS = 60 * 60 * 1000

function at(iso: string): Date {
  return new Date(iso)
}

describe('shiftWindowPhase', () => {
  it('is planned just before starts_at', () => {
    expect(shiftWindowPhase(LIVE_SHIFT, at('2026-11-22T06:59:59.999Z'))).toBe('planned')
  })

  it('is active exactly at starts_at', () => {
    expect(shiftWindowPhase(LIVE_SHIFT, at(LIVE_SHIFT.starts_at))).toBe('active')
  })

  it('stays active until just before ends_at', () => {
    expect(shiftWindowPhase(LIVE_SHIFT, at('2026-11-22T14:59:59.999Z'))).toBe('active')
  })

  it('is finishing exactly at ends_at', () => {
    expect(shiftWindowPhase(LIVE_SHIFT, at(LIVE_SHIFT.ends_at))).toBe('finishing')
  })

  it('stays finishing until just before ends_at + 48 hours', () => {
    const justBeforeClose = new Date(new Date(LIVE_SHIFT.ends_at).getTime() + 48 * HOUR_MS - 1)
    expect(shiftWindowPhase(LIVE_SHIFT, justBeforeClose)).toBe('finishing')
  })

  it('is closed exactly at ends_at + 48 hours', () => {
    const closeMoment = new Date(new Date(LIVE_SHIFT.ends_at).getTime() + 48 * HOUR_MS)
    expect(shiftWindowPhase(LIVE_SHIFT, closeMoment)).toBe('closed')
  })

  it('is legacy when both times are null', () => {
    const legacyShift = { starts_at: null, ends_at: null }
    expect(shiftWindowPhase(legacyShift, at('2026-11-22T10:00:00.000Z'))).toBe('legacy')
  })
})

describe('crewCanEdit', () => {
  it('is true only for active and finishing', () => {
    expect(crewCanEdit('active')).toBe(true)
    expect(crewCanEdit('finishing')).toBe(true)
    expect(crewCanEdit('planned')).toBe(false)
    expect(crewCanEdit('closed')).toBe(false)
    expect(crewCanEdit('legacy')).toBe(false)
  })
})

describe('rangesOverlap', () => {
  const morning = { start: at('2026-11-22T07:00:00Z'), end: at('2026-11-22T15:00:00Z') }

  it('is true for partly overlapping ranges', () => {
    const lateStart = { start: at('2026-11-22T14:00:00Z'), end: at('2026-11-22T22:00:00Z') }
    expect(rangesOverlap(morning, lateStart)).toBe(true)
    expect(rangesOverlap(lateStart, morning)).toBe(true)
  })

  it('is false when edges only touch', () => {
    const midday = { start: at('2026-11-22T15:00:00Z'), end: at('2026-11-22T23:00:00Z') }
    expect(rangesOverlap(morning, midday)).toBe(false)
    expect(rangesOverlap(midday, morning)).toBe(false)
  })

  it('is true when one range contains the other', () => {
    const inside = { start: at('2026-11-22T09:00:00Z'), end: at('2026-11-22T10:00:00Z') }
    expect(rangesOverlap(morning, inside)).toBe(true)
    expect(rangesOverlap(inside, morning)).toBe(true)
  })

  it('is false for clearly separate ranges', () => {
    const nextDay = { start: at('2026-11-23T07:00:00Z'), end: at('2026-11-23T15:00:00Z') }
    expect(rangesOverlap(morning, nextDay)).toBe(false)
  })
})

describe('defaultShiftHours', () => {
  it('gives morning 07:00-15:00', () => {
    expect(defaultShiftHours('morning')).toEqual({ start: '07:00', end: '15:00' })
  })

  it('gives midday 15:00-21:00', () => {
    expect(defaultShiftHours('midday')).toEqual({ start: '15:00', end: '21:00' })
  })

  it('gives null for kinds without fixed hours', () => {
    expect(defaultShiftHours('reinforcement')).toBeNull()
    expect(defaultShiftHours('escort')).toBeNull()
    expect(defaultShiftHours('other')).toBeNull()
  })
})

describe('isShiftEventWindowOpen', () => {
  const MIN_MS = 60 * 1000
  const DAY_MS = 24 * HOUR_MS
  const startMs = new Date(LIVE_SHIFT.starts_at).getTime()
  const endMs = new Date(LIVE_SHIFT.ends_at).getTime()
  const atMs = (ms: number) => new Date(ms)

  it('is false when starts_at and ends_at are both null', () => {
    expect(isShiftEventWindowOpen({ starts_at: null, ends_at: null }, atMs(startMs))).toBe(false)
  })

  it('is false when only starts_at is set', () => {
    expect(isShiftEventWindowOpen({ starts_at: LIVE_SHIFT.starts_at, ends_at: null }, atMs(startMs))).toBe(false)
  })

  it('is false when only ends_at is set', () => {
    expect(isShiftEventWindowOpen({ starts_at: null, ends_at: LIVE_SHIFT.ends_at }, atMs(endMs - HOUR_MS))).toBe(false)
  })

  it('opens exactly 30 minutes before the start', () => {
    expect(isShiftEventWindowOpen(LIVE_SHIFT, atMs(startMs - 30 * MIN_MS))).toBe(true)
  })

  it('is still closed 30 minutes and 1 ms before the start', () => {
    expect(isShiftEventWindowOpen(LIVE_SHIFT, atMs(startMs - 30 * MIN_MS - 1))).toBe(false)
  })

  it('is closed one hour before the start', () => {
    expect(isShiftEventWindowOpen(LIVE_SHIFT, atMs(startMs - HOUR_MS))).toBe(false)
  })

  it('is open during the shift', () => {
    expect(isShiftEventWindowOpen(LIVE_SHIFT, atMs(startMs + 3 * HOUR_MS))).toBe(true)
  })

  it('is open exactly at ends_at', () => {
    expect(isShiftEventWindowOpen(LIVE_SHIFT, atMs(endMs))).toBe(true)
  })

  it('is open 48 hours after the end, when crew editing has already closed', () => {
    const now = atMs(endMs + 48 * HOUR_MS)
    expect(crewCanEdit(shiftWindowPhase(LIVE_SHIFT, now))).toBe(false)
    expect(isShiftEventWindowOpen(LIVE_SHIFT, now)).toBe(true)
  })

  it('is open 29 days after the end', () => {
    expect(isShiftEventWindowOpen(LIVE_SHIFT, atMs(endMs + 29 * DAY_MS))).toBe(true)
  })

  it('is open 1 ms before ends_at + 30 days', () => {
    expect(isShiftEventWindowOpen(LIVE_SHIFT, atMs(endMs + 30 * DAY_MS - 1))).toBe(true)
  })

  it('is closed exactly at ends_at + 30 days', () => {
    expect(isShiftEventWindowOpen(LIVE_SHIFT, atMs(endMs + 30 * DAY_MS))).toBe(false)
  })

  it('is closed 31 days after the end', () => {
    expect(isShiftEventWindowOpen(LIVE_SHIFT, atMs(endMs + 31 * DAY_MS))).toBe(false)
  })

  it('works for a shift crossing midnight', () => {
    const night = { starts_at: '2026-11-22T21:00:00.000Z', ends_at: '2026-11-23T05:00:00.000Z' }
    expect(isShiftEventWindowOpen(night, at('2026-11-22T20:30:00.000Z'))).toBe(true)
    expect(isShiftEventWindowOpen(night, at('2026-11-22T20:29:59.999Z'))).toBe(false)
    expect(isShiftEventWindowOpen(night, at('2026-11-23T01:00:00.000Z'))).toBe(true)
    expect(isShiftEventWindowOpen(night, at('2026-12-23T04:59:59.999Z'))).toBe(true)
    expect(isShiftEventWindowOpen(night, at('2026-12-23T05:00:00.000Z'))).toBe(false)
  })

  it('reads timezone offsets in the ISO strings', () => {
    // 09:00+02:00 = 07:00Z, 18:00+03:00 = 15:00Z
    const offset = { starts_at: '2026-11-22T09:00:00+02:00', ends_at: '2026-11-22T18:00:00+03:00' }
    expect(isShiftEventWindowOpen(offset, at('2026-11-22T06:30:00.000Z'))).toBe(true)
    expect(isShiftEventWindowOpen(offset, at('2026-11-22T06:29:59.999Z'))).toBe(false)
    expect(isShiftEventWindowOpen(offset, at('2026-12-22T14:59:59.999Z'))).toBe(true)
    expect(isShiftEventWindowOpen(offset, at('2026-12-22T15:00:00.000Z'))).toBe(false)
  })
})

describe('canCreateShiftEvent', () => {
  const insideWindow = at('2026-11-22T10:00:00.000Z')
  const tooEarly = at('2026-11-22T06:29:59.999Z')
  const tooLate = at('2026-12-22T15:00:00.000Z')
  const none = { canManage: false, managesEveryShift: false, viewerAssigned: false }
  const roles = {
    lead: { ...none, canManage: true },
    admin: { ...none, managesEveryShift: true },
    'assigned crew': { ...none, viewerAssigned: true },
  }

  for (const [name, role] of Object.entries(roles)) {
    it(`${name}: true inside the window`, () => {
      expect(canCreateShiftEvent({ ...role, shift: LIVE_SHIFT, now: insideWindow })).toBe(true)
    })
    it(`${name}: true 48 hours after the end`, () => {
      const now = new Date(new Date(LIVE_SHIFT.ends_at).getTime() + 48 * HOUR_MS)
      expect(canCreateShiftEvent({ ...role, shift: LIVE_SHIFT, now })).toBe(true)
    })
    it(`${name}: true exactly 30 minutes before the start`, () => {
      expect(canCreateShiftEvent({ ...role, shift: LIVE_SHIFT, now: at('2026-11-22T06:30:00.000Z') })).toBe(true)
    })
    it(`${name}: false before the window`, () => {
      expect(canCreateShiftEvent({ ...role, shift: LIVE_SHIFT, now: tooEarly })).toBe(false)
    })
    it(`${name}: ${name === 'admin'} after the window`, () => {
      expect(canCreateShiftEvent({ ...role, shift: LIVE_SHIFT, now: tooLate })).toBe(name === 'admin')
    })
    it(`${name}: false when the shift has no hours`, () => {
      expect(
        canCreateShiftEvent({ ...role, shift: { starts_at: null, ends_at: null }, now: insideWindow }),
      ).toBe(false)
    })
  }

  it('someone who is none of those is false even inside the window', () => {
    expect(canCreateShiftEvent({ ...none, shift: LIVE_SHIFT, now: insideWindow })).toBe(false)
  })

  it('someone who is none of those is false 48 hours after the end', () => {
    const now = new Date(new Date(LIVE_SHIFT.ends_at).getTime() + 48 * HOUR_MS)
    expect(canCreateShiftEvent({ ...none, shift: LIVE_SHIFT, now })).toBe(false)
  })
})
