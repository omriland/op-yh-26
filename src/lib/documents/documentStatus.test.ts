import { describe, expect, it } from 'vitest'
import { isOverdue, signatureStampDescriptor } from './documentStatus'

// A due date is a calendar day in Israel, and the whole of that day is still on time.
const DUE_DATE = '2026-12-15'
const DAY_BEFORE_DUE = new Date('2026-12-14T12:00:00+02:00')
const ON_DUE_DATE = new Date('2026-12-15T12:00:00+02:00')
const DAY_AFTER_DUE = new Date('2026-12-16T12:00:00+02:00')

describe('isOverdue', () => {
  it('is not overdue the day before the due date', () => {
    expect(isOverdue(DUE_DATE, DAY_BEFORE_DUE)).toBe(false)
  })

  it('is not overdue on the due date itself', () => {
    expect(isOverdue(DUE_DATE, ON_DUE_DATE)).toBe(false)
  })

  it('is overdue the day after the due date', () => {
    expect(isOverdue(DUE_DATE, DAY_AFTER_DUE)).toBe(true)
  })

  it('is still on time in the last minute of the due date in Israel', () => {
    expect(isOverdue(DUE_DATE, new Date('2026-12-15T23:59:00+02:00'))).toBe(false)
  })

  it('is overdue just after midnight in Israel, while UTC is still on the due date', () => {
    expect(isOverdue(DUE_DATE, new Date('2026-12-16T00:30:00+02:00'))).toBe(true)
  })

  it('is never overdue without a due date', () => {
    expect(isOverdue(null, DAY_AFTER_DUE)).toBe(false)
  })
})

describe('signatureStampDescriptor', () => {
  const signedAt = '2026-12-10T09:30:00Z'

  it('is signed, with the signing date, when a signature exists', () => {
    expect(signatureStampDescriptor(signedAt, DUE_DATE, ON_DUE_DATE)).toEqual({
      state: 'signed',
      signedAt,
    })
  })

  it('stays signed after the due date has passed', () => {
    expect(signatureStampDescriptor(signedAt, DUE_DATE, DAY_AFTER_DUE)).toEqual({
      state: 'signed',
      signedAt,
    })
  })

  it('is overdue when unsigned and past the due date', () => {
    expect(signatureStampDescriptor(null, DUE_DATE, DAY_AFTER_DUE)).toEqual({ state: 'overdue' })
  })

  it('is pending when unsigned on the due date', () => {
    expect(signatureStampDescriptor(null, DUE_DATE, ON_DUE_DATE)).toEqual({ state: 'pending' })
  })

  it('is pending when unsigned and there is no due date', () => {
    expect(signatureStampDescriptor(null, null, DAY_AFTER_DUE)).toEqual({ state: 'pending' })
  })
})
