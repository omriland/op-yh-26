import { describe, expect, it } from 'vitest'
import { KM_GAP_AUTO_APPROVE_LIMIT, resolveSmallKmGap } from './kmDiscrepancyReport'

// gap = odometer km - lead km. The lead's km is 100 in these cases.
describe('resolveSmallKmGap', () => {
  it('uses a limit of 10 km', () => {
    expect(KM_GAP_AUTO_APPROVE_LIMIT).toBe(10)
  })

  it.each([
    [9, 'raise_lead'],
    [9.9, 'raise_lead'],
    [10, 'leave_for_admin'],
    [0, 'keep_lead'],
    [-9, 'keep_lead'],
    [-9.9, 'keep_lead'],
    [-10, 'leave_for_admin'],
    [0.1, 'raise_lead'],
    [25, 'leave_for_admin'],
    [-25, 'leave_for_admin'],
  ])('gap %s gives %s', (gap, expected) => {
    expect(resolveSmallKmGap(100, 100 + gap)).toBe(expected)
  })

  it('leaves the row for an admin when a number is missing', () => {
    expect(resolveSmallKmGap(null, 105)).toBe('leave_for_admin')
    expect(resolveSmallKmGap(100, null)).toBe('leave_for_admin')
    expect(resolveSmallKmGap(null, null)).toBe('leave_for_admin')
  })

  it('treats a lead km of 0 like any other number', () => {
    expect(resolveSmallKmGap(0, 5)).toBe('raise_lead')
    expect(resolveSmallKmGap(0, 10)).toBe('leave_for_admin')
  })
})
