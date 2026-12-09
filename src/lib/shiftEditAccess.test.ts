import { describe, expect, it } from 'vitest'
import {
  canCreateShift,
  canManageShifts,
  shiftEditButtonVisible,
  shiftEditLockedMessage,
} from './shiftEditAccess'
import { SHIFT_CREW_EDIT_EXPIRED_MESSAGE } from './shiftCrewEditLimit'
import type { ShiftPhase } from './shiftWindow'

const PAST_DATE = '2020-01-01'
const FUTURE_DATE = '2999-01-01'
const NOW = new Date('2026-11-20T12:00:00Z')
const DAY_MS = 24 * 60 * 60 * 1000
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY_MS).toISOString()
const dateDaysAgo = (days: number) => daysAgo(days).slice(0, 10)
const ALL_PHASES: ShiftPhase[] = ['planned', 'active', 'finishing', 'closed', 'legacy']

describe('canManageShifts', () => {
  it('lets super_admin, admin and shift_lead manage', () => {
    expect(canManageShifts(['super_admin'])).toBe(true)
    expect(canManageShifts(['admin'])).toBe(true)
    expect(canManageShifts(['shift_lead'])).toBe(true)
  })

  it('does not let a plain responder or nobody manage', () => {
    expect(canManageShifts(['responder'])).toBe(false)
    expect(canManageShifts([])).toBe(false)
  })
})

describe('canCreateShift', () => {
  it('does not let a super_admin alone create a shift', () => {
    expect(canCreateShift(['super_admin'])).toBe(false)
  })

  it('lets shift_lead and admin create', () => {
    expect(canCreateShift(['shift_lead'])).toBe(true)
    expect(canCreateShift(['admin'])).toBe(true)
  })

  it('does not let a responder create', () => {
    expect(canCreateShift(['responder'])).toBe(false)
  })
})

describe('shiftEditButtonVisible', () => {
  it('shows the button to a manager in every phase, even a future date', () => {
    for (const phase of ALL_PHASES) {
      expect(
        shiftEditButtonVisible({
          manages: true,
          viewerAssigned: false,
          shiftDate: FUTURE_DATE,
          phase,
          endsAt: daysAgo(10),
          now: NOW,
        }),
      ).toBe(true)
    }
  })

  it('hides the button from assigned crew while the shift is active or finishing', () => {
    for (const phase of ['active', 'finishing'] as ShiftPhase[]) {
      expect(
        shiftEditButtonVisible({
          manages: false,
          viewerAssigned: true,
          shiftDate: PAST_DATE,
          phase,
          endsAt: daysAgo(10),
          now: NOW,
        }),
      ).toBe(false)
    }
  })

  it('shows the button to assigned crew in a closed shift once the date is reached', () => {
    expect(
      shiftEditButtonVisible({
        manages: false,
        viewerAssigned: true,
        shiftDate: dateDaysAgo(10),
        phase: 'closed',
        endsAt: daysAgo(10),
        now: NOW,
      }),
    ).toBe(true)
  })

  it('shows the button to crew on a shift without hours dated 10 days ago', () => {
    expect(
      shiftEditButtonVisible({
        manages: false,
        viewerAssigned: true,
        shiftDate: dateDaysAgo(10),
        phase: 'legacy',
        endsAt: null,
        now: NOW,
      }),
    ).toBe(true)
  })

  it('hides the button from assigned crew when the shift date is in the future', () => {
    const endsAtByPhase: Array<[ShiftPhase, string | null]> = [
      ['closed', daysAgo(10)],
      ['legacy', null],
    ]
    for (const [phase, endsAt] of endsAtByPhase) {
      expect(
        shiftEditButtonVisible({
          manages: false,
          viewerAssigned: true,
          shiftDate: FUTURE_DATE,
          phase,
          endsAt,
          now: NOW,
        }),
      ).toBe(false)
    }
  })

  it('hides the button from someone who is neither a manager nor on the crew', () => {
    for (const phase of ALL_PHASES) {
      expect(
        shiftEditButtonVisible({
          manages: false,
          viewerAssigned: false,
          shiftDate: PAST_DATE,
          phase,
          endsAt: daysAgo(10),
          now: NOW,
        }),
      ).toBe(false)
    }
  })
})

describe('the 30-day crew limit on the edit button', () => {
  const crewInput = {
    manages: false,
    viewerAssigned: true,
    phase: 'closed' as ShiftPhase,
    now: NOW,
  }

  it('shows the button to crew on a shift that ended 10 days ago', () => {
    expect(
      shiftEditButtonVisible({ ...crewInput, shiftDate: dateDaysAgo(10), endsAt: daysAgo(10) }),
    ).toBe(true)
  })

  it('hides the button from crew on a shift that ended 31 days ago', () => {
    expect(
      shiftEditButtonVisible({ ...crewInput, shiftDate: dateDaysAgo(31), endsAt: daysAgo(31) }),
    ).toBe(false)
  })

  it('hides the button from crew on a shift without hours dated 31 days ago', () => {
    expect(
      shiftEditButtonVisible({
        ...crewInput,
        phase: 'legacy',
        shiftDate: dateDaysAgo(31),
        endsAt: null,
      }),
    ).toBe(false)
  })

  it('keeps the button for a manager on a shift that ended a year ago', () => {
    expect(
      shiftEditButtonVisible({
        ...crewInput,
        manages: true,
        viewerAssigned: false,
        shiftDate: dateDaysAgo(365),
        endsAt: daysAgo(365),
      }),
    ).toBe(true)
  })
})

describe('shiftEditLockedMessage', () => {
  const crewInput = {
    manages: false,
    viewerAssigned: true,
    shiftDate: dateDaysAgo(31),
    endsAt: daysAgo(31),
    now: NOW,
  }

  it('gives the 30-day message to assigned crew once the limit passed', () => {
    expect(shiftEditLockedMessage(crewInput)).toBe(SHIFT_CREW_EDIT_EXPIRED_MESSAGE)
  })

  it('gives no message to a manager on an expired shift', () => {
    expect(shiftEditLockedMessage({ ...crewInput, manages: true })).toBeNull()
  })

  it('gives the 30-day message to crew on a shift without hours dated 31 days ago', () => {
    expect(
      shiftEditLockedMessage({ ...crewInput, shiftDate: dateDaysAgo(31), endsAt: null }),
    ).toBe(SHIFT_CREW_EDIT_EXPIRED_MESSAGE)
  })

  it('gives no message to crew inside the limit', () => {
    expect(
      shiftEditLockedMessage({ ...crewInput, shiftDate: dateDaysAgo(10), endsAt: daysAgo(10) }),
    ).toBeNull()
  })

  it('gives no message to crew before the shift date', () => {
    expect(
      shiftEditLockedMessage({ ...crewInput, shiftDate: FUTURE_DATE, endsAt: null }),
    ).toBeNull()
  })

  it('gives no message to someone not on the crew', () => {
    expect(shiftEditLockedMessage({ ...crewInput, viewerAssigned: false })).toBeNull()
  })
})
