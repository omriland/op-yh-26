import { describe, expect, it } from 'vitest'
import { canChangeShiftEventType, hasShiftManagerPowers } from './shiftManagerAccess'

describe('hasShiftManagerPowers', () => {
  it('is true for a מנהל משמרות, a מנהל and a מנהל־על', () => {
    expect(hasShiftManagerPowers(['shift_manager', 'shift_lead', 'responder'])).toBe(true)
    expect(hasShiftManagerPowers(['admin'])).toBe(true)
    expect(hasShiftManagerPowers(['super_admin'])).toBe(true)
  })

  it('is false for a plain אחמ״ש, a מתנדב and nobody', () => {
    expect(hasShiftManagerPowers(['shift_lead', 'responder'])).toBe(false)
    expect(hasShiftManagerPowers(['shift_lead'])).toBe(false)
    expect(hasShiftManagerPowers(['responder'])).toBe(false)
    expect(hasShiftManagerPowers([])).toBe(false)
  })

  it('mirrors the database helper has_shift_manager_powers', () => {
    const roles = ['shift_manager', 'admin', 'super_admin', 'shift_lead', 'responder'] as const
    const allowed = roles.filter((role) => hasShiftManagerPowers([role]))
    expect(allowed).toEqual(['shift_manager', 'admin', 'super_admin'])
  })
})

describe('canChangeShiftEventType', () => {
  it('follows the powers, so a plain אחמ״ש keeps the read-only row', () => {
    expect(canChangeShiftEventType(['shift_lead', 'responder'])).toBe(false)
    expect(canChangeShiftEventType(['shift_manager', 'shift_lead', 'responder'])).toBe(true)
    expect(canChangeShiftEventType(['admin'])).toBe(true)
    expect(canChangeShiftEventType(['super_admin'])).toBe(true)
  })
})
