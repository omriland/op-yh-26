import { describe, expect, it } from 'vitest'
import {
  apiCallLine,
  runLine,
  sanitizeReason,
} from '../../supabase/functions/_shared/volunteerSyncLog'

const API_KEY = 'sk_live_abcdef1234567890'

describe('apiCallLine', () => {
  it('logs a good volunteer system call with status, count and duration at info level', () => {
    const line = apiCallLine({
      target: 'volunteer_system',
      endpoint: 'volunteers',
      ok: true,
      durationMs: 412.6,
      httpStatus: 200,
      envelopeOk: true,
      recordCount: 172,
    })
    const fields = JSON.parse(line.text)
    expect(line.level).toBe('info')
    expect(fields).toMatchObject({
      event: 'volunteer_sync.api_call',
      level: 'info',
      target: 'volunteer_system',
      endpoint: 'volunteers',
      ok: true,
      httpStatus: 200,
      envelopeOk: true,
      recordCount: 172,
      durationMs: 413,
      timedOut: false,
    })
    expect(fields.error).toBeUndefined()
  })

  it('logs a failed call at error level with the reason and the timeout flag', () => {
    const line = apiCallLine({
      target: 'volunteer_system',
      endpoint: 'absences',
      ok: false,
      durationMs: 20000,
      httpStatus: null,
      timedOut: true,
      error: 'volunteer system call timed out',
    })
    const fields = JSON.parse(line.text)
    expect(line.level).toBe('error')
    expect(fields).toMatchObject({ level: 'error', ok: false, timedOut: true, error: 'volunteer system call timed out' })
  })

  it('keeps only numbers from database counts', () => {
    const line = apiCallLine({
      target: 'database',
      endpoint: 'volunteer_sync_apply',
      ok: true,
      durationMs: 30,
      counts: { updated: 3, note: 'שם פרטי', nested: { a: 1 } },
    })
    expect(JSON.parse(line.text).counts).toEqual({ updated: 3 })
  })

  it('removes the api key, phone numbers and emails from an error message', () => {
    const line = apiCallLine({
      target: 'volunteer_system',
      endpoint: 'volunteers',
      ok: false,
      durationMs: 5,
      error: `bad key ${API_KEY} for 050-123-4567 or dana@example.com`,
      secrets: [API_KEY],
    })
    expect(line.text).not.toContain(API_KEY)
    expect(line.text).not.toContain('050-123-4567')
    expect(line.text).not.toContain('dana@example.com')
  })

  it('removes a long key-like value even when it was not passed as a secret', () => {
    const line = apiCallLine({
      target: 'resend',
      endpoint: 'alert_email',
      ok: false,
      durationMs: 5,
      error: 'denied re_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789',
    })
    expect(line.text).not.toContain('AbCdEfGhIjKlMnOpQrStUvWxYz0123456789')
  })

  it('never contains a url or query string', () => {
    const line = apiCallLine({ target: 'volunteer_system', endpoint: 'absences', ok: true, durationMs: 1, recordCount: 4 })
    expect(line.text).not.toMatch(/https?:|\?|apikey/i)
  })
})

describe('sanitizeReason', () => {
  it('shortens very long text', () => {
    expect(sanitizeReason('a '.repeat(300)).length).toBeLessThanOrEqual(203)
  })
})

describe('runLine', () => {
  it('logs a good run at info level', () => {
    const line = runLine({ outcome: 'applied', mode: 'live', counts: { updated: 2 }, durationMs: 900, consecutiveFailures: 0 })
    expect(JSON.parse(line.text)).toMatchObject({
      event: 'volunteer_sync.run',
      level: 'info',
      outcome: 'applied',
      mode: 'live',
      consecutiveFailures: 0,
    })
  })

  it('logs a failed run at error level and cleans the reason', () => {
    const line = runLine({
      outcome: 'failed',
      mode: 'live',
      counts: { reason: 'error for 052-765-4321', endpoint: 'volunteers' },
      durationMs: 100,
      consecutiveFailures: 2,
    })
    expect(line.level).toBe('error')
    expect(line.text).not.toContain('052-765-4321')
    expect(JSON.parse(line.text).consecutiveFailures).toBe(2)
  })
})
