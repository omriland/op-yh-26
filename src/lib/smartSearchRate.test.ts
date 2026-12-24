import { describe, expect, it } from 'vitest'
import {
  COUNTED_ROWS,
  PARSES_PER_MINUTE,
  returnParseSlot,
  takeParseSlot,
} from '../../supabase/functions/_shared/smartSearchRate'

describe('takeParseSlot', () => {
  const fill = (recent: Map<string, number[]>, at: number) =>
    Array.from({ length: PARSES_PER_MINUTE }, () => takeParseSlot(recent, 'dana', at))

  it('stops calls sent together at the limit', () => {
    const recent = new Map<string, number[]>()
    expect(fill(recent, 0).every(Boolean)).toBe(true)
    expect(takeParseSlot(recent, 'dana', 0)).toBe(false)
  })
  it('counts each user alone', () => {
    const recent = new Map<string, number[]>()
    fill(recent, 0)
    expect(takeParseSlot(recent, 'yossi', 0)).toBe(true)
  })
  it('opens again after a minute, even if the user kept trying', () => {
    const recent = new Map<string, number[]>()
    fill(recent, 0)
    expect(takeParseSlot(recent, 'dana', 59_999)).toBe(false)
    expect(takeParseSlot(recent, 'dana', 60_000)).toBe(true)
  })
  it('gives back only the slot of a call that never reached the model', () => {
    const recent = new Map<string, number[]>()
    fill(recent, 0)
    returnParseSlot(recent, 'dana', 0)
    expect(takeParseSlot(recent, 'dana', 1)).toBe(true)
    expect(takeParseSlot(recent, 'dana', 1)).toBe(false)
  })
  it('forgets users who stopped searching', () => {
    const recent = new Map<string, number[]>()
    fill(recent, 0)
    takeParseSlot(recent, 'yossi', 60_000)
    expect([...recent.keys()]).toEqual(['yossi'])
  })
})

describe('COUNTED_ROWS', () => {
  it('leaves out refused attempts, so the limit cannot extend itself', () => {
    expect(COUNTED_ROWS).toBe('reason.is.null,reason.not.in.(rate_limited,network,not_configured)')
  })
})
