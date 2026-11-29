import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  LOG_EDIT_WINDOW_MS,
  canEditOwnFinalLog,
  nextFinalizedAt,
} from './responderLogEditWindow'

const NOW = new Date('2026-11-29T16:00:00.000Z')
const HOUR = 60 * 60 * 1000

describe('nextFinalizedAt', () => {
  it('does not start the clock on a draft save', () => {
    expect(
      nextFinalizedAt({
        previousStatus: 'pending',
        nextStatus: 'in_progress',
        finalizedAt: null,
        now: NOW,
      }),
    ).toBeNull()
  })

  it('starts the clock the first time the report becomes done', () => {
    expect(
      nextFinalizedAt({
        previousStatus: 'in_progress',
        nextStatus: 'done',
        finalizedAt: null,
        now: NOW,
      }),
    ).toBe(NOW.toISOString())
  })

  it('does not move the clock when the finished report is saved again', () => {
    const first = '2026-11-29T10:00:00.000Z'
    expect(
      nextFinalizedAt({
        previousStatus: 'done',
        nextStatus: 'done',
        finalizedAt: first,
        now: NOW,
      }),
    ).toBe(first)
  })

  it('keeps the first clock when a reopened report is finished again', () => {
    const first = '2026-11-29T10:00:00.000Z'
    expect(
      nextFinalizedAt({
        previousStatus: 'in_progress',
        nextStatus: 'done',
        finalizedAt: first,
        now: NOW,
      }),
    ).toBe(first)
  })
})

describe('canEditOwnFinalLog', () => {
  const finished = '2026-11-29T04:00:00.000Z'

  it('allows an edit 11 hours 59 minutes after the first final save', () => {
    expect(
      canEditOwnFinalLog({
        participationStatus: 'done',
        finalizedAt: finished,
        eventStatus: 'done',
        eventCancelled: false,
        now: new Date(Date.parse(finished) + LOG_EDIT_WINDOW_MS - 60 * 1000),
      }),
    ).toBe(true)
  })

  it('locks the report once 12 hours have passed', () => {
    expect(
      canEditOwnFinalLog({
        participationStatus: 'done',
        finalizedAt: finished,
        eventStatus: 'done',
        eventCancelled: false,
        now: new Date(Date.parse(finished) + LOG_EDIT_WINDOW_MS),
      }),
    ).toBe(false)
  })

  it('still allows the edit when the event itself is already done', () => {
    expect(
      canEditOwnFinalLog({
        participationStatus: 'done',
        finalizedAt: new Date(NOW.getTime() - HOUR).toISOString(),
        eventStatus: 'done',
        eventCancelled: false,
        now: NOW,
      }),
    ).toBe(true)
  })

  it('does not open the window on a cancelled event', () => {
    expect(
      canEditOwnFinalLog({
        participationStatus: 'done',
        finalizedAt: new Date(NOW.getTime() - HOUR).toISOString(),
        eventStatus: 'done',
        eventCancelled: true,
        now: NOW,
      }),
    ).toBe(false)
  })

  it('keeps a finished report with no clock locked', () => {
    expect(
      canEditOwnFinalLog({
        participationStatus: 'done',
        finalizedAt: null,
        eventStatus: 'partial',
        eventCancelled: false,
        now: NOW,
      }),
    ).toBe(false)
  })

  it('leaves a report that is not finished editable', () => {
    expect(
      canEditOwnFinalLog({
        participationStatus: 'in_progress',
        finalizedAt: null,
        eventStatus: 'in_progress',
        eventCancelled: false,
        now: NOW,
      }),
    ).toBe(true)
  })
})

describe('responder log edit window migration', () => {
  const sql = readFileSync(
    resolve(
      import.meta.dirname,
      '../../supabase/migrations/20261129120000_responder_log_edit_window.sql',
    ),
    'utf8',
  )

  it('stores the first final time and opens the row for 12 hours', () => {
    expect(sql).toContain('finalized_at timestamptz')
    expect(sql).toContain("interval '12 hours'")
    expect(sql).toContain('responder_log_edit_open')
    expect(sql).toContain('security definer')
    expect(sql).not.toMatch(/update\s+public\.event_responders\s+set\s+finalized_at/i)
  })

  it('does not read events from the volunteer update policy', () => {
    const policy = sql.slice(sql.indexOf('create policy event_responders_self_update'))
    expect(policy).toContain('responder_id = auth.uid()')
    expect(policy).toContain('public.responder_log_edit_open(event_id, status, finalized_at)')
    expect(policy).not.toMatch(/from\s+public\.events/i)
  })
})
