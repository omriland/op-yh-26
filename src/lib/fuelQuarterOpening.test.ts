import { describe, expect, it } from 'vitest'
import { resolveOpeningBalances, type LegacyBalanceRow } from './fuelQuarterOpening'

const legacyRows: LegacyBalanceRow[] = [
  { responder_id: 'a', balance_km: 120, opens_year: 2026, opens_quarter: 4 },
  { responder_id: 'b', balance_km: -45, opens_year: 2026, opens_quarter: 4 },
]

describe('resolveOpeningBalances', () => {
  it('uses the previous locked quarter and ignores legacy balances', () => {
    const result = resolveOpeningBalances({
      year: 2026,
      quarter: 4,
      previousQuarterLocked: true,
      previousRemainingByUser: { a: 10 },
      legacyRows,
    })
    expect(result).toEqual({ a: 10 })
  })

  it('uses legacy balances when previous is not locked and the quarter matches', () => {
    const result = resolveOpeningBalances({
      year: 2026,
      quarter: 4,
      previousQuarterLocked: false,
      previousRemainingByUser: {},
      legacyRows,
    })
    expect(result).toEqual({ a: 120, b: -45 })
  })

  it('returns nothing for a different quarter', () => {
    const result = resolveOpeningBalances({
      year: 2027,
      quarter: 1,
      previousQuarterLocked: false,
      previousRemainingByUser: {},
      legacyRows,
    })
    expect(result).toEqual({})
  })

  it('keeps a negative legacy balance', () => {
    const result = resolveOpeningBalances({
      year: 2026,
      quarter: 4,
      previousQuarterLocked: false,
      previousRemainingByUser: {},
      legacyRows: [legacyRows[1]],
    })
    expect(result.b).toBe(-45)
  })

  it('returns nothing when there are no legacy rows', () => {
    const result = resolveOpeningBalances({
      year: 2026,
      quarter: 4,
      previousQuarterLocked: false,
      previousRemainingByUser: {},
      legacyRows: [],
    })
    expect(result).toEqual({})
  })
})
