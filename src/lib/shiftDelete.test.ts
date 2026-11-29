import { describe, expect, it } from 'vitest'
import type { ShiftBornEventSnapshot } from './shiftBornEvents'
import {
  SHIFT_DELETE_BLOCKED_REASON,
  getShiftDeleteAccess,
  hasResponderLoggedOnShift,
  isShiftCreator,
  shiftDeleteErrorMessage,
} from './shiftDelete'

const LEAD = 'lead-1'
const OTHER_LEAD = 'lead-2'

function emptyEvent(over: Partial<ShiftBornEventSnapshot> = {}): ShiftBornEventSnapshot {
  return {
    status: 'in_progress',
    police_event_id: null,
    treatment_detail: null,
    treatment_notes: null,
    road_id: null,
    location: null,
    treated_count: 0,
    ...over,
  }
}

function noActivity(over: Partial<Parameters<typeof hasResponderLoggedOnShift>[0]> = {}) {
  return {
    odometerStart: null,
    odometerEnd: null,
    shiftBornEvents: [] as ShiftBornEventSnapshot[],
    manualLinkedEventCount: 0,
    ...over,
  }
}

describe('isShiftCreator', () => {
  it('uses created_by when it is set', () => {
    expect(isShiftCreator({ created_by: LEAD, shift_lead_id: OTHER_LEAD }, LEAD)).toBe(true)
    expect(isShiftCreator({ created_by: OTHER_LEAD, shift_lead_id: LEAD }, LEAD)).toBe(false)
  })

  it('falls back to the shift lead for old shifts with no created_by', () => {
    expect(isShiftCreator({ created_by: null, shift_lead_id: LEAD }, LEAD)).toBe(true)
    expect(isShiftCreator({ created_by: null, shift_lead_id: OTHER_LEAD }, LEAD)).toBe(false)
  })

  it('is false when nobody is recorded, or the viewer is unknown', () => {
    expect(isShiftCreator({ created_by: null, shift_lead_id: null }, LEAD)).toBe(false)
    expect(isShiftCreator({ created_by: LEAD, shift_lead_id: LEAD }, null)).toBe(false)
  })
})

describe('hasResponderLoggedOnShift', () => {
  it('is false for a fresh shift with only empty event slots', () => {
    expect(
      hasResponderLoggedOnShift(
        noActivity({ shiftBornEvents: [emptyEvent(), emptyEvent()] }),
      ),
    ).toBe(false)
  })

  it('is true when either odometer was entered', () => {
    expect(hasResponderLoggedOnShift(noActivity({ odometerStart: 120500 }))).toBe(true)
    expect(hasResponderLoggedOnShift(noActivity({ odometerEnd: 120540 }))).toBe(true)
  })

  it('is true when a shift-born event has any filled data', () => {
    const filled = [
      emptyEvent({ police_event_id: '12345' }),
      emptyEvent({ treatment_detail: 'החלפת גלגל' }),
      emptyEvent({ treatment_notes: 'הערה' }),
      emptyEvent({ road_id: 'road-1' }),
      emptyEvent({ location: 'ק"מ 12' }),
      emptyEvent({ treated_count: 1 }),
    ]
    for (const event of filled) {
      expect(hasResponderLoggedOnShift(noActivity({ shiftBornEvents: [emptyEvent(), event] }))).toBe(true)
    }
  })

  it('is true when a shift-born event is marked done, even with no fields', () => {
    expect(
      hasResponderLoggedOnShift(noActivity({ shiftBornEvents: [emptyEvent({ status: 'done' })] })),
    ).toBe(true)
  })

  it('ignores whitespace-only text', () => {
    expect(
      hasResponderLoggedOnShift(
        noActivity({ shiftBornEvents: [emptyEvent({ police_event_id: '   ', location: ' ' })] }),
      ),
    ).toBe(false)
  })

  it('is true when a manual event is linked to the shift', () => {
    expect(hasResponderLoggedOnShift(noActivity({ manualLinkedEventCount: 1 }))).toBe(true)
  })
})

describe('shiftDeleteErrorMessage', () => {
  it('keeps a Hebrew refusal from the server', () => {
    expect(shiftDeleteErrorMessage(SHIFT_DELETE_BLOCKED_REASON)).toBe(SHIFT_DELETE_BLOCKED_REASON)
  })

  it('replaces technical or missing text with a Hebrew sentence', () => {
    for (const message of ['TypeError: Failed to fetch', 'deadlock detected', '', null, undefined]) {
      expect(shiftDeleteErrorMessage(message)).toBe('מחיקת המשמרת נכשלה. נסו שוב.')
    }
  })
})

describe('getShiftDeleteAccess', () => {
  const ownShift = { created_by: LEAD, shift_lead_id: LEAD }

  it('lets an admin delete any shift, even after logging', () => {
    const logged = noActivity({ odometerStart: 1 })
    expect(
      getShiftDeleteAccess({ viewer: { id: 'admin-1', role: 'admin' }, shift: ownShift, activity: logged }),
    ).toEqual({ kind: 'allowed' })
  })

  it('hides the button from a super admin without the admin role, as the server refuses them', () => {
    expect(
      getShiftDeleteAccess({
        viewer: { id: 'root-1', role: 'super_admin' },
        shift: ownShift,
        activity: noActivity(),
      }),
    ).toEqual({ kind: 'hidden' })
  })

  it('lets the creating shift lead delete an untouched shift', () => {
    expect(
      getShiftDeleteAccess({
        viewer: { id: LEAD, role: 'shift_lead' },
        shift: ownShift,
        activity: noActivity({ shiftBornEvents: [emptyEvent()] }),
      }),
    ).toEqual({ kind: 'allowed' })
  })

  it('treats the lead of an old shift (no created_by) as its creator', () => {
    expect(
      getShiftDeleteAccess({
        viewer: { id: LEAD, role: 'shift_lead' },
        shift: { created_by: null, shift_lead_id: LEAD },
        activity: noActivity(),
      }),
    ).toEqual({ kind: 'allowed' })
  })

  it('blocks the creating lead with a Hebrew reason once responders logged something', () => {
    const access = getShiftDeleteAccess({
      viewer: { id: LEAD, role: 'shift_lead' },
      shift: ownShift,
      activity: noActivity({ manualLinkedEventCount: 2 }),
    })
    expect(access).toEqual({ kind: 'blocked', reason: SHIFT_DELETE_BLOCKED_REASON })
    expect(SHIFT_DELETE_BLOCKED_REASON).toBe('לא ניתן למחוק: כבר תועדו נתונים במשמרת')
  })

  it('hides the button from a shift lead who did not create the shift', () => {
    expect(
      getShiftDeleteAccess({
        viewer: { id: LEAD, role: 'shift_lead' },
        shift: { created_by: OTHER_LEAD, shift_lead_id: LEAD },
        activity: noActivity(),
      }),
    ).toEqual({ kind: 'hidden' })
  })

  it('hides the button from other roles and from signed-out viewers', () => {
    for (const role of ['responder', null] as const) {
      expect(
        getShiftDeleteAccess({
          viewer: { id: LEAD, role },
          shift: ownShift,
          activity: noActivity(),
        }),
      ).toEqual({ kind: 'hidden' })
    }
  })
})
