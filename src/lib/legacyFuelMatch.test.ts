import { describe, expect, it } from 'vitest'
import {
  buildLegacyBalancesSql,
  matchLegacyFuelRecords,
  normaliseHebrewName,
  type LegacyFuelProfile,
  type LegacyFuelRecord,
} from './legacyFuelMatch'

const ID_A = '11111111-1111-4111-8111-111111111111'
const ID_B = '22222222-2222-4222-8222-222222222222'
const ID_C = '33333333-3333-4333-8333-333333333333'

const profile = (id: string, full_name: string, callsign: string | null): LegacyFuelProfile => ({
  id,
  full_name,
  callsign,
  active: true,
})
const record = (callsign: string, fullName: string, balanceKm: number): LegacyFuelRecord => ({
  callsign,
  fullName,
  balanceKm,
})

describe('normaliseHebrewName', () => {
  it('trims and collapses repeated spaces', () => {
    expect(normaliseHebrewName('  דנה   כהן ')).toBe('דנה כהן')
  })

  it('strips nikud', () => {
    expect(normaliseHebrewName('דָּנָה כֹּהֵן')).toBe('דנה כהן')
  })

  it('strips geresh, gershayim and quote marks', () => {
    expect(normaliseHebrewName('ג׳ורג׳ בן־"דוד"')).toBe(normaliseHebrewName("ג'ורג' בן־דוד"))
    expect(normaliseHebrewName('צה״ל')).toBe('צהל')
    expect(normaliseHebrewName('ד’אנה')).toBe('דאנה')
  })
})

describe('matchLegacyFuelRecords', () => {
  it('matches on the exact trimmed callsign first', () => {
    const result = matchLegacyFuelRecords(
      [record(' נ-21 ', 'שם אחר לגמרי', 120)],
      [profile(ID_A, 'דנה כהן', 'נ-21')],
    )
    expect(result.matched).toEqual([{ record: record(' נ-21 ', 'שם אחר לגמרי', 120), responderId: ID_A, by: 'callsign' }])
    expect(result.callsignChanged).toEqual([])
  })

  it('goes to callsignChanged when the callsign differs but the name matches', () => {
    const rec = record('נ-21', 'דנה כהן', 50)
    const result = matchLegacyFuelRecords([rec], [profile(ID_A, 'דנה כהן', 'נ-99')])
    expect(result.matched).toEqual([])
    expect(result.callsignChanged).toEqual([
      { record: rec, responderId: ID_A, profileCallsign: 'נ-99' },
    ])
  })

  it('matches a name by itself when the old record has no callsign', () => {
    const rec = record('', 'דנה כהן', 5)
    const result = matchLegacyFuelRecords([rec], [profile(ID_A, 'דנה כהן', 'נ-99')])
    expect(result.matched).toEqual([{ record: rec, responderId: ID_A, by: 'name' }])
  })

  it('matches first and last name in reversed order', () => {
    const rec = record('', 'כהן דנה', 10)
    const result = matchLegacyFuelRecords([rec], [profile(ID_A, 'דנה כהן', null)])
    expect(result.matched).toHaveLength(1)
    expect(result.matched[0]?.responderId).toBe(ID_A)
  })

  it('ignores nikud and geresh differences', () => {
    const rec = record('', "ג'ורג' כֹּהֵן", 10)
    const result = matchLegacyFuelRecords([rec], [profile(ID_A, 'ג׳ורג׳ כהן', null)])
    expect(result.matched).toHaveLength(1)
  })

  it('reports two profiles with the same name as ambiguous', () => {
    const rec = record('נ-1', 'דנה כהן', 10)
    const result = matchLegacyFuelRecords(
      [rec],
      [profile(ID_A, 'דנה כהן', 'נ-7'), profile(ID_B, 'כהן דנה', 'נ-8')],
    )
    expect(result.matched).toEqual([])
    expect(result.ambiguous).toEqual([{ record: rec, candidateIds: [ID_A, ID_B] }])
  })

  it('reports two profiles with the same callsign as ambiguous', () => {
    const rec = record('נ-1', 'דנה כהן', 10)
    const result = matchLegacyFuelRecords(
      [rec],
      [profile(ID_A, 'א ב', 'נ-1'), profile(ID_B, 'ג ד', 'נ-1')],
    )
    expect(result.ambiguous).toHaveLength(1)
  })

  it('reports a record with no candidate as unmatched', () => {
    const rec = record('נ-5', 'אין כזה', 10)
    const result = matchLegacyFuelRecords([rec], [profile(ID_A, 'דנה כהן', 'נ-1')])
    expect(result.unmatched).toEqual([rec])
  })

  it('does not guess from a single-word name', () => {
    const rec = record('', 'דנה', 10)
    const result = matchLegacyFuelRecords([rec], [profile(ID_A, 'דנה כהן', null)])
    expect(result.unmatched).toEqual([rec])
  })

  it('keeps negative balances', () => {
    const result = matchLegacyFuelRecords([record('נ-21', 'דנה כהן', -340)], [profile(ID_A, 'דנה כהן', 'נ-21')])
    expect(result.matched[0]?.record.balanceKm).toBe(-340)
  })

  it('reports two records that land on one profile as ambiguous', () => {
    const first = record('נ-21', 'דנה כהן', 10)
    const second = record('', 'כהן דנה', 20)
    const result = matchLegacyFuelRecords([first, second], [profile(ID_A, 'דנה כהן', 'נ-21')])
    expect(result.matched).toEqual([])
    expect(result.ambiguous.map((entry) => entry.record)).toEqual([first, second])
  })
})

describe('buildLegacyBalancesSql', () => {
  const rows = [
    { responderId: ID_A, balanceKm: -340.5, legacyCallsign: 'נ-21' },
    { responderId: ID_B, balanceKm: 12, legacyCallsign: "o'brien" },
  ]

  it('is an idempotent upsert keyed on responder_id for Q4 2026', () => {
    const sql = buildLegacyBalancesSql(rows)
    expect(sql).toMatch(/insert into public\.fuel_legacy_balances \(responder_id, balance_km, legacy_callsign, opens_year, opens_quarter\)/)
    expect(sql).toMatch(/on conflict \(responder_id\) do update set/)
    expect(sql).toContain(`'${ID_A}', -340.5, 'נ-21', 2026, 4`)
    expect(sql).toContain(`'${ID_B}', 12, 'o''brien', 2026, 4`)
  })

  it('rejects an id that is not a UUID or a balance that is not a number', () => {
    expect(() => buildLegacyBalancesSql([{ responderId: '123456789', balanceKm: 1, legacyCallsign: 'x' }])).toThrow()
    expect(() => buildLegacyBalancesSql([{ responderId: ID_C, balanceKm: Number.NaN, legacyCallsign: 'x' }])).toThrow()
  })
})
