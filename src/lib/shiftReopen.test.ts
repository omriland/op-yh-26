import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())
const maybeSingle = vi.hoisted(() => vi.fn())
const from = vi.hoisted(() => vi.fn())
vi.mock('./supabase', () => ({ supabase: { rpc, from } }))

import { crewEditExpired } from './shiftCrewEditLimit'
import { canReopenShiftBornEvent, shiftBornFillAccess } from './shiftBornEvents'
import { shiftEditButtonVisible, shiftEditLockedMessage } from './shiftEditAccess'
import {
  SHIFT_REOPEN_CANCELLED_NOTE,
  SHIFT_REOPEN_CLOSE_FAILED,
  SHIFT_REOPEN_FAILED,
  canEndShiftReopen,
  canOfferShiftReopen,
  chosenReopenEventIds,
  closeShiftReopen,
  fetchShiftReopenedUntil,
  reopenDialogEvents,
  reopenShiftForCrew,
  reopenWindowOpen,
  shiftReopenError,
  shiftReopenLine,
  unfinishedEventsNote,
  validReopenDays,
} from './shiftReopen'
import { deriveShiftLogStatus } from './shiftLogStatus'
import { canCreateShiftEvent, isShiftEventWindowOpen, shiftWindowPhase } from './shiftWindow'

const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000
const NOW = new Date('2026-12-20T12:00:00Z')
const atOffset = (ms: number) => new Date(NOW.getTime() + ms).toISOString()
const FUTURE = atOffset(3 * DAY_MS)
const PAST = atOffset(-HOUR_MS)

// A shift with hours that ended 40 days ago, and one that ended 2 hours ago.
const OLD_HOURS = { starts_at: atOffset(-40 * DAY_MS - 8 * HOUR_MS), ends_at: atOffset(-40 * DAY_MS) }
const FRESH_HOURS = { starts_at: atOffset(-10 * HOUR_MS), ends_at: atOffset(-2 * HOUR_MS) }

beforeEach(() => {
  rpc.mockReset()
  maybeSingle.mockReset()
  from.mockReset()
})

describe('reopenWindowOpen', () => {
  it('is closed with no date', () => {
    expect(reopenWindowOpen(null, NOW)).toBe(false)
    expect(reopenWindowOpen(undefined, NOW)).toBe(false)
  })

  it('is open before the end and closed at it', () => {
    expect(reopenWindowOpen(FUTURE, NOW)).toBe(true)
    expect(reopenWindowOpen(NOW.toISOString(), NOW)).toBe(false)
    expect(reopenWindowOpen(PAST, NOW)).toBe(false)
  })
})

describe('crewEditExpired with a reopen', () => {
  const old = { shift_date: '2026-11-10', ends_at: OLD_HOURS.ends_at }
  const legacy = { shift_date: '2026-11-10', ends_at: null }

  it('is expired for a shift older than 30 days, with hours or without', () => {
    expect(crewEditExpired(old, NOW)).toBe(true)
    expect(crewEditExpired(legacy, NOW)).toBe(true)
  })

  it('is not expired while the reopen is open, with hours or without', () => {
    expect(crewEditExpired({ ...old, crew_reopened_until: FUTURE }, NOW)).toBe(false)
    expect(crewEditExpired({ ...legacy, crew_reopened_until: FUTURE }, NOW)).toBe(false)
  })

  it('is expired again once the reopen has ended', () => {
    expect(crewEditExpired({ ...old, crew_reopened_until: PAST }, NOW)).toBe(true)
    expect(crewEditExpired({ ...legacy, crew_reopened_until: PAST }, NOW)).toBe(true)
  })

  it('never shortens the normal 30 days: a recent shift stays open after the reopen ended', () => {
    const recent = { shift_date: '2026-12-19', ends_at: FRESH_HOURS.ends_at, crew_reopened_until: PAST }
    expect(crewEditExpired(recent, NOW)).toBe(false)
  })
})

describe('isShiftEventWindowOpen and canCreateShiftEvent with a reopen', () => {
  it('stays closed 40 days after the end without a reopen', () => {
    expect(isShiftEventWindowOpen(OLD_HOURS, NOW)).toBe(false)
  })

  it('opens again while a reopen is open', () => {
    expect(isShiftEventWindowOpen({ ...OLD_HOURS, crew_reopened_until: FUTURE }, NOW)).toBe(true)
  })

  it('closes when the reopen ends', () => {
    expect(isShiftEventWindowOpen({ ...OLD_HOURS, crew_reopened_until: PAST }, NOW)).toBe(false)
  })

  it('keeps the 30 minutes before the start: a reopen does not open a shift that has not begun', () => {
    const future = { starts_at: atOffset(DAY_MS), ends_at: atOffset(DAY_MS + 8 * HOUR_MS) }
    expect(isShiftEventWindowOpen({ ...future, crew_reopened_until: FUTURE }, NOW)).toBe(false)
  })

  it('never opens a shift without hours', () => {
    expect(
      isShiftEventWindowOpen({ starts_at: null, ends_at: null, crew_reopened_until: FUTURE }, NOW),
    ).toBe(false)
  })

  it('lets a crew member add an event on an old shift only during the reopen', () => {
    const base = { canManage: false, managesEveryShift: false, viewerAssigned: true, now: NOW }
    expect(canCreateShiftEvent({ ...base, shift: OLD_HOURS })).toBe(false)
    expect(canCreateShiftEvent({ ...base, shift: { ...OLD_HOURS, crew_reopened_until: FUTURE } })).toBe(true)
  })
})

describe('shiftEditButtonVisible and the locked message with a reopen', () => {
  const crew = { manages: false, viewerAssigned: true, now: NOW }

  it('hides עריכה from crew in the first 48 hours after the end', () => {
    const phase = shiftWindowPhase(FRESH_HOURS, NOW)
    expect(phase).toBe('finishing')
    expect(
      shiftEditButtonVisible({ ...crew, shiftDate: '2026-12-20', phase, endsAt: FRESH_HOURS.ends_at }),
    ).toBe(false)
  })

  it('shows עריכה to crew in the first 48 hours while a reopen is open', () => {
    expect(
      shiftEditButtonVisible({
        ...crew,
        shiftDate: '2026-12-20',
        phase: 'finishing',
        endsAt: FRESH_HOURS.ends_at,
        reopenedUntil: FUTURE,
      }),
    ).toBe(true)
  })

  it('still hides it from someone off the crew, and before the shift date', () => {
    expect(
      shiftEditButtonVisible({
        ...crew,
        viewerAssigned: false,
        shiftDate: '2026-12-20',
        phase: 'finishing',
        endsAt: FRESH_HOURS.ends_at,
        reopenedUntil: FUTURE,
      }),
    ).toBe(false)
    expect(
      shiftEditButtonVisible({
        ...crew,
        shiftDate: '2999-01-01',
        phase: 'finishing',
        endsAt: FRESH_HOURS.ends_at,
        reopenedUntil: FUTURE,
      }),
    ).toBe(false)
  })

  it('shows עריכה on a shift older than 30 days only during the reopen', () => {
    const input = { ...crew, shiftDate: '2026-11-10', phase: 'closed' as const, endsAt: OLD_HOURS.ends_at }
    expect(shiftEditButtonVisible(input)).toBe(false)
    expect(shiftEditButtonVisible({ ...input, reopenedUntil: FUTURE })).toBe(true)
    expect(shiftEditButtonVisible({ ...input, reopenedUntil: PAST })).toBe(false)
  })

  it('shows עריכה on a shift without hours older than 30 days only during the reopen', () => {
    const input = { ...crew, shiftDate: '2026-11-10', phase: 'legacy' as const, endsAt: null }
    expect(shiftEditButtonVisible(input)).toBe(false)
    expect(shiftEditButtonVisible({ ...input, reopenedUntil: FUTURE })).toBe(true)
  })

  it('drops the 30-day message during the reopen', () => {
    const input = { manages: false, viewerAssigned: true, shiftDate: '2026-11-10', endsAt: OLD_HOURS.ends_at, now: NOW }
    expect(shiftEditLockedMessage(input)).not.toBeNull()
    expect(shiftEditLockedMessage({ ...input, reopenedUntil: FUTURE })).toBeNull()
  })

  it('keeps the manager button as it was', () => {
    expect(
      shiftEditButtonVisible({
        manages: true,
        viewerAssigned: false,
        shiftDate: '2026-11-10',
        phase: 'closed',
        endsAt: OLD_HOURS.ends_at,
        now: NOW,
      }),
    ).toBe(true)
  })
})

describe('the shared report during a reopen', () => {
  const crewBase = {
    canManage: false,
    onCrew: true,
    beforeShiftDate: false,
    done: true,
    crewEditExpired: false,
  }

  it('keeps a done event on a shift without hours read-only for crew with no reopen', () => {
    expect(shiftBornFillAccess({ ...crewBase, phase: 'legacy' }).readOnly).toBe(true)
  })

  it('lets crew edit a done event on a shift without hours during the reopen', () => {
    expect(shiftBornFillAccess({ ...crewBase, phase: 'legacy', reopenWindowOpen: true })).toEqual({
      readOnly: false,
      note: null,
    })
    expect(shiftBornFillAccess({ ...crewBase, reopenWindowOpen: true })).toEqual({
      readOnly: false,
      note: null,
    })
  })

  it('does not let a reopen override the shift date rule or an expired window', () => {
    expect(
      shiftBornFillAccess({ ...crewBase, done: false, phase: 'legacy', beforeShiftDate: true, reopenWindowOpen: true })
        .readOnly,
    ).toBe(true)
    expect(
      shiftBornFillAccess({ ...crewBase, phase: 'legacy', crewEditExpired: true, reopenWindowOpen: true }).readOnly,
    ).toBe(true)
  })

  const doneCrew = { canManage: false, onCrew: true, phase: 'legacy' as const, done: true, crewEditExpired: false }

  it('offers פתיחה מחדש on a shift without hours only during the reopen', () => {
    expect(canReopenShiftBornEvent(doneCrew)).toBe(false)
    expect(canReopenShiftBornEvent({ ...doneCrew, reopenWindowOpen: true })).toBe(true)
    expect(canReopenShiftBornEvent({ ...doneCrew, canManage: true })).toBe(false)
    expect(canReopenShiftBornEvent({ ...doneCrew, canManage: true, reopenWindowOpen: true })).toBe(true)
  })

  it('never offers it on a cancelled or an unfinished event', () => {
    expect(canReopenShiftBornEvent({ ...doneCrew, reopenWindowOpen: true, cancelled: true })).toBe(false)
    expect(canReopenShiftBornEvent({ ...doneCrew, reopenWindowOpen: true, done: false })).toBe(false)
  })

  it('does not change a shift with hours', () => {
    const hours = { ...doneCrew, phase: 'closed' as const }
    expect(canReopenShiftBornEvent(hours)).toBe(true)
    expect(canReopenShiftBornEvent({ ...hours, crewEditExpired: true })).toBe(false)
  })
})

describe('canOfferShiftReopen and canEndShiftReopen', () => {
  const finished = { logStatus: 'closed' as const, windowOpen: false, crewDaysPassed: false }
  const unfinished = { ...finished, logStatus: 'draft' as const }
  const managers = [['admin'], ['super_admin']] as const
  const others = [['shift_manager', 'shift_lead', 'responder'], ['shift_lead'], ['responder']] as const

  it('offers the button to a מנהל and to a מנהל־על on a finished shift', () => {
    for (const roles of managers) expect(canOfferShiftReopen({ ...finished, roles })).toBe(true)
  })

  it('does not offer it on an unfinished shift while the crew still has its 30 days', () => {
    for (const roles of managers) {
      expect(canOfferShiftReopen({ ...unfinished, roles })).toBe(false)
      expect(canOfferShiftReopen({ ...unfinished, logStatus: 'in_progress', roles })).toBe(false)
    }
  })

  it('offers it on an unfinished shift once the 30 days have passed', () => {
    for (const roles of managers) {
      expect(canOfferShiftReopen({ ...unfinished, crewDaysPassed: true, roles })).toBe(true)
      expect(canOfferShiftReopen({ ...unfinished, logStatus: 'in_progress', crewDaysPassed: true, roles })).toBe(true)
    }
  })

  it('keeps it for a second press while the window is open, after an event was reopened', () => {
    for (const roles of managers) expect(canOfferShiftReopen({ ...unfinished, windowOpen: true, roles })).toBe(true)
  })

  it('never offers it to a מנהל משמרות, an אחמ״ש or a volunteer', () => {
    const everyReason = { logStatus: 'closed' as const, windowOpen: true, crewDaysPassed: true }
    for (const roles of others) expect(canOfferShiftReopen({ ...everyReason, roles })).toBe(false)
  })

  it('offers ending a window only to those two, only while it is open', () => {
    for (const roles of managers) {
      expect(canEndShiftReopen(roles, FUTURE, NOW)).toBe(true)
      expect(canEndShiftReopen(roles, PAST, NOW)).toBe(false)
      expect(canEndShiftReopen(roles, null, NOW)).toBe(false)
    }
    for (const roles of others) expect(canEndShiftReopen(roles, FUTURE, NOW)).toBe(false)
  })

  it('counts the events the crew never finished, without done and cancelled ones', () => {
    const event = (id: string, status: string, is_cancelled = false) => ({ id, status, is_cancelled })
    const done = event('a', 'done')
    const cancelled = event('b', 'in_progress', true)
    expect(unfinishedEventsNote([done, cancelled])).toBeNull()
    expect(unfinishedEventsNote([done, cancelled, event('c', 'in_progress')])).toContain('אירוע אחד')
    expect(unfinishedEventsNote([done, event('c', 'in_progress'), event('d', 'in_progress')])).toMatch(/^2 אירועים/)
  })

  it('agrees with the shift stamp: a reopened event moves a closed shift off נסגרה', () => {
    const done = { status: 'done' as const, police_event_id: '1', treatment_detail: 'x', treatment_notes: null, treated_count: 0 }
    const shift = { vehicle_type: 'patrol_north' as const, odometer_start: 10, odometer_end: 20 }
    expect(deriveShiftLogStatus({ ...shift, events: [done, done] })).toBe('closed')
    expect(deriveShiftLogStatus({ ...shift, events: [done, { ...done, status: 'in_progress' }] })).toBe('draft')
  })
})

describe('the day count', () => {
  it('accepts 1 to 30 whole days', () => {
    expect(validReopenDays(1)).toBe(true)
    expect(validReopenDays(7)).toBe(true)
    expect(validReopenDays(30)).toBe(true)
  })

  it('refuses 0, 31, fractions and not-a-number', () => {
    for (const days of [0, 31, -1, 2.5, Number.NaN]) expect(validReopenDays(days)).toBe(false)
  })
})

describe('reopenDialogEvents and chosenReopenEventIds', () => {
  const events = [
    { id: 'a', status: 'done', event_type: { name: 'תאונה' }, police_event_id: '1234' },
    { id: 'b', status: 'done', is_cancelled: true, event_type: { name: 'תקוע' }, police_event_id: null },
    { id: 'c', status: 'in_progress', event_type: { name: 'נטוש' } },
    { id: 'd', status: 'done', event_type: null },
  ]

  it('lists done events only, with a cancelled one greyed', () => {
    const rows = reopenDialogEvents(events)
    expect(rows.map((row) => row.id)).toEqual(['a', 'b', 'd'])
    expect(rows[0]).toEqual({ id: 'a', label: 'תאונה · 1234', selectable: true, note: null })
    expect(rows[1]).toMatchObject({ id: 'b', label: 'תקוע', selectable: false, note: SHIFT_REOPEN_CANCELLED_NOTE })
    expect(rows[2]!.label).toBe('אירוע')
  })

  it('sends only ticked events that can be reopened', () => {
    const rows = reopenDialogEvents(events)
    expect(chosenReopenEventIds(rows, new Set())).toEqual([])
    expect(chosenReopenEventIds(rows, new Set(['a', 'b', 'c']))).toEqual(['a'])
  })
})

describe('shiftReopenLine and shiftReopenError', () => {
  it('names the end of the window', () => {
    expect(shiftReopenLine('2026-12-27T12:30:00Z')).toMatch(/^המשמרת נפתחה לתיעוד עד 27\.12\.2026/)
  })

  it('shows the Hebrew refusals of the database and maps a missing permission', () => {
    expect(shiftReopenError('ניתן לפתוח לתיעוד רק משמרת שנסגרה.', SHIFT_REOPEN_FAILED)).toBe(
      'ניתן לפתוח לתיעוד רק משמרת שנסגרה.',
    )
    expect(shiftReopenError('אין הרשאה', SHIFT_REOPEN_FAILED)).toBe('אין לך הרשאה לפעולה זו.')
  })

  it('hides technical text', () => {
    expect(shiftReopenError('FetchError: Failed to fetch', SHIFT_REOPEN_FAILED)).toBe(SHIFT_REOPEN_FAILED)
    expect(shiftReopenError(undefined, SHIFT_REOPEN_CLOSE_FAILED)).toBe(SHIFT_REOPEN_CLOSE_FAILED)
  })
})

describe('the database calls', () => {
  it('reopens with the shift, the days and the ticked events', async () => {
    rpc.mockResolvedValue({ data: '2026-12-27T12:00:00Z', error: null })
    const result = await reopenShiftForCrew({ shiftId: 's1', days: 7, eventIds: ['a', 'b'] })
    expect(rpc).toHaveBeenCalledWith('reopen_shift_for_crew', {
      p_shift_id: 's1',
      p_days: 7,
      p_event_ids: ['a', 'b'],
    })
    expect(result).toEqual({ ok: true, until: '2026-12-27T12:00:00Z' })
  })

  it('does not call the database for a bad day count', async () => {
    expect(await reopenShiftForCrew({ shiftId: 's1', days: 0, eventIds: [] })).toEqual({
      ok: false,
      error: SHIFT_REOPEN_FAILED,
    })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('returns the refusal text', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'ניתן לפתוח לתיעוד רק משמרת שנסגרה.' } })
    expect(await reopenShiftForCrew({ shiftId: 's1', days: 7, eventIds: [] })).toEqual({
      ok: false,
      error: 'ניתן לפתוח לתיעוד רק משמרת שנסגרה.',
    })
  })

  it('ends a window', async () => {
    rpc.mockResolvedValue({ data: null, error: null })
    expect(await closeShiftReopen('s1')).toEqual({ ok: true })
    expect(rpc).toHaveBeenCalledWith('close_shift_reopen', { p_shift_id: 's1' })
    rpc.mockResolvedValue({ data: null, error: { message: 'x' } })
    expect(await closeShiftReopen('s1')).toEqual({ ok: false, error: SHIFT_REOPEN_CLOSE_FAILED })
  })

  function stubShiftRead(result: { data: unknown; error: unknown }) {
    maybeSingle.mockResolvedValue(result)
    const eq = vi.fn(() => ({ maybeSingle }))
    const select = vi.fn(() => ({ eq }))
    from.mockReturnValue({ select })
    return { select, eq }
  }

  it('reads the window on its own', async () => {
    const { select, eq } = stubShiftRead({ data: { crew_reopened_until: FUTURE }, error: null })
    expect(await fetchShiftReopenedUntil('s1')).toBe(FUTURE)
    expect(from).toHaveBeenCalledWith('shifts')
    expect(select).toHaveBeenCalledWith('crew_reopened_until')
    expect(eq).toHaveBeenCalledWith('id', 's1')
  })

  it('reads a missing column or a failed read as never reopened', async () => {
    stubShiftRead({ data: null, error: { message: 'column shifts.crew_reopened_until does not exist' } })
    expect(await fetchShiftReopenedUntil('s1')).toBeNull()
    stubShiftRead({ data: { crew_reopened_until: null }, error: null })
    expect(await fetchShiftReopenedUntil('s1')).toBeNull()
    expect(await fetchShiftReopenedUntil(null)).toBeNull()
  })
})
