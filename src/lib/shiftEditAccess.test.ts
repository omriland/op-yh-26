import { describe, expect, it } from 'vitest'
import {
  canCreateShift,
  canManageShifts,
  shiftEditButtonVisible,
} from './shiftEditAccess'
import type { ShiftPhase } from './shiftWindow'

const PAST_DATE = '2020-01-01'
const FUTURE_DATE = '2999-01-01'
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
        }),
      ).toBe(false)
    }
  })

  it('shows the button to assigned crew in closed or legacy once the date is reached', () => {
    for (const phase of ['closed', 'legacy'] as ShiftPhase[]) {
      expect(
        shiftEditButtonVisible({
          manages: false,
          viewerAssigned: true,
          shiftDate: PAST_DATE,
          phase,
        }),
      ).toBe(true)
    }
  })

  it('hides the button from assigned crew when the shift date is in the future', () => {
    for (const phase of ['closed', 'legacy'] as ShiftPhase[]) {
      expect(
        shiftEditButtonVisible({
          manages: false,
          viewerAssigned: true,
          shiftDate: FUTURE_DATE,
          phase,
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
        }),
      ).toBe(false)
    }
  })
})
