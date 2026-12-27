import { describe, expect, it } from 'vitest'
import type { AppRole } from './auth'
import { managerMayWriteShiftMedia, managesEveryShift } from './managerShiftAccess'

const OTHER_ROLES: AppRole[] = ['shift_manager', 'shift_lead', 'responder']
const SHIFT_EVENT = { origin: 'shift', is_cancelled: false }

describe('managesEveryShift', () => {
  it('is true for a מנהל and for a מנהל־על, each on their own', () => {
    expect(managesEveryShift(['admin'])).toBe(true)
    expect(managesEveryShift(['super_admin'])).toBe(true)
  })

  it('is false for every other role, even all of them together', () => {
    expect(managesEveryShift(OTHER_ROLES)).toBe(false)
    expect(managesEveryShift([])).toBe(false)
  })
})

describe('managerMayWriteShiftMedia', () => {
  it('lets a manager add photos to a shift event', () => {
    expect(managerMayWriteShiftMedia(SHIFT_EVENT, ['admin'])).toBe(true)
    expect(managerMayWriteShiftMedia(SHIFT_EVENT, ['super_admin'])).toBe(true)
  })

  it('refuses a cancelled event', () => {
    expect(managerMayWriteShiftMedia({ ...SHIFT_EVENT, is_cancelled: true }, ['admin'])).toBe(false)
  })

  it('refuses a regular event, which keeps its own rules', () => {
    expect(managerMayWriteShiftMedia({ origin: 'manual', is_cancelled: false }, ['admin'])).toBe(false)
    expect(managerMayWriteShiftMedia({ is_cancelled: false }, ['admin'])).toBe(false)
  })

  it('refuses a shift lead, a shift manager and a volunteer', () => {
    expect(managerMayWriteShiftMedia(SHIFT_EVENT, OTHER_ROLES)).toBe(false)
  })
})
