import { describe, expect, it } from 'vitest'
import {
  checkRunSafety,
  failureAlertText,
  shouldAlert,
  unknownStatusesToAlert,
} from '../../supabase/functions/_shared/volunteerSyncGuards'

const NOW = new Date('2026-12-15T12:00:00Z')

function minutesBeforeNow(minutes: number): string {
  return new Date(NOW.getTime() - minutes * 60_000).toISOString()
}

function alertState(overrides: Record<string, unknown> = {}) {
  return {
    consecutiveFailures: 0,
    lastGoodAt: minutesBeforeNow(5) as string | null,
    alertOpen: false,
    runWasGood: false,
    ...overrides,
  }
}

describe('checkRunSafety', () => {
  const lastGood = { volunteerCount: 172, absenceCount: 47 }

  it('fails when volunteers drop below half of the last good run (85 of 172)', () => {
    expect(checkRunSafety({ volunteerCount: 85, absenceCount: 47 }, lastGood).ok).toBe(false)
  })

  it('passes at exactly half of the last good volunteers (86 of 172)', () => {
    expect(checkRunSafety({ volunteerCount: 86, absenceCount: 47 }, lastGood).ok).toBe(true)
  })

  it('fails when absences drop below half of the last good run (4 of 47)', () => {
    expect(checkRunSafety({ volunteerCount: 172, absenceCount: 4 }, lastGood).ok).toBe(false)
  })

  it('passes with 0 absences when the last good run had fewer than 10 (0 of 5)', () => {
    const result = checkRunSafety({ volunteerCount: 172, absenceCount: 0 }, { volunteerCount: 172, absenceCount: 5 })
    expect(result.ok).toBe(true)
  })

  it('applies the absence check from 10 absences in the last good run', () => {
    const result = checkRunSafety({ volunteerCount: 172, absenceCount: 4 }, { volunteerCount: 172, absenceCount: 10 })
    expect(result.ok).toBe(false)
  })

  it.each([100, 500, 1000])('fails for an exact volunteer count of %i', (count) => {
    expect(checkRunSafety({ volunteerCount: count, absenceCount: 47 }, { volunteerCount: null, absenceCount: null }).ok).toBe(false)
  })

  it.each([100, 500, 1000])('fails for an exact absence count of %i', (count) => {
    expect(checkRunSafety({ volunteerCount: 172, absenceCount: count }, { volunteerCount: null, absenceCount: null }).ok).toBe(false)
  })

  it('passes a count next to a suspicious exact count', () => {
    expect(checkRunSafety({ volunteerCount: 499, absenceCount: 501 }, { volunteerCount: null, absenceCount: null }).ok).toBe(true)
  })

  it('passes the first run, when there is no last good run', () => {
    const result = checkRunSafety({ volunteerCount: 172, absenceCount: 47 }, { volunteerCount: null, absenceCount: null })
    expect(result.ok).toBe(true)
  })

  it('accepts a real drop only after 12 failed count checks in a row', () => {
    const dropped = { volunteerCount: 40, absenceCount: 0 }
    expect(checkRunSafety(dropped, lastGood, 11).ok).toBe(false)
    expect(checkRunSafety(dropped, lastGood, 12).ok).toBe(true)
  })

  it('still fails a hidden cap after 12 failed count checks', () => {
    expect(checkRunSafety({ volunteerCount: 500, absenceCount: 47 }, lastGood, 12).ok).toBe(false)
  })

  it('says why it failed', () => {
    const result = checkRunSafety({ volunteerCount: 85, absenceCount: 47 }, lastGood)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.reason).toMatch(/volunteer/i)
  })
})

describe('shouldAlert', () => {
  it('fires at 2 failures in a row', () => {
    expect(shouldAlert(alertState({ consecutiveFailures: 2 }), NOW)).toBe('alert')
  })

  it('does not fire at 1 failure', () => {
    expect(shouldAlert(alertState({ consecutiveFailures: 1 }), NOW)).toBe('none')
  })

  it('alerts only once per incident', () => {
    expect(shouldAlert(alertState({ consecutiveFailures: 2, alertOpen: true }), NOW)).toBe('none')
    expect(shouldAlert(alertState({ consecutiveFailures: 40, alertOpen: true }), NOW)).toBe('none')
  })

  it('alerts when the last good run is over 60 minutes ago', () => {
    expect(shouldAlert(alertState({ lastGoodAt: minutesBeforeNow(61) }), NOW)).toBe('alert')
  })

  it('does not alert when the last good run is 59 minutes ago', () => {
    expect(shouldAlert(alertState({ lastGoodAt: minutesBeforeNow(59) }), NOW)).toBe('none')
  })

  it('does not alert for stale data again while the alert is open', () => {
    expect(shouldAlert(alertState({ lastGoodAt: minutesBeforeNow(120), alertOpen: true }), NOW)).toBe('none')
  })

  it('does not alert on a fresh install that has never had a good run', () => {
    expect(shouldAlert(alertState({ lastGoodAt: null, consecutiveFailures: 1 }), NOW)).toBe('none')
  })

  it('sends a recovery when the alert is open and the run is good', () => {
    const state = alertState({ alertOpen: true, runWasGood: true, consecutiveFailures: 0, lastGoodAt: minutesBeforeNow(0) })
    expect(shouldAlert(state, NOW)).toBe('recover')
  })

  it('sends no recovery when the run is good but no alert is open', () => {
    expect(shouldAlert(alertState({ runWasGood: true }), NOW)).toBe('none')
  })

  it('sends no recovery while the run failed', () => {
    expect(shouldAlert(alertState({ alertOpen: true, runWasGood: false, consecutiveFailures: 2 }), NOW)).toBe('none')
  })
})

describe('failureAlertText', () => {
  const text = failureAlertText({
    endpoint: 'absences',
    reason: 'volunteer system answered HTTP 503',
    consecutiveFailures: 2,
    lastGoodAt: minutesBeforeNow(10),
  })

  it('says what failed, why, how many runs in a row, and the last good run', () => {
    expect(text).toContain('absences')
    expect(text).toContain('HTTP 503')
    expect(text).toContain('2 ריצות ברצף')
    expect(text).toContain('2026')
  })

  it('says so when there was never a good run', () => {
    const never = failureAlertText({ endpoint: 'volunteers', reason: 'x', consecutiveFailures: 2, lastGoodAt: null })
    expect(never).toContain('עדיין לא הייתה ריצה תקינה')
  })
})

describe('unknownStatusesToAlert', () => {
  it('returns values not alerted before, once each', () => {
    expect(unknownStatusesToAlert(['חדש', 'חדש', 'אחר'], ['אחר'])).toEqual(['חדש'])
  })

  it('returns nothing when every value was alerted before', () => {
    expect(unknownStatusesToAlert(['חדש'], ['חדש'])).toEqual([])
  })
})
