import { describe, expect, it } from 'vitest'
import {
  COUNT_DECREASE_BLOCKED,
  SHIFT_BORN_DONE_LOCKED,
  SHIFT_BORN_TOO_EARLY,
  SHIFT_BORN_TYPE_MARK,
  canReopenShiftBornEvent,
  shiftBornMediaWritable,
  STALE_SAVE_MESSAGE,
  eventLeadDisplayName,
  eventTypeName,
  isShiftBornEventEmpty,
  lastSavedByLabel,
  mineShiftBornIsOpen,
  shiftBornBeforeShiftDate,
  shiftBornFillAccess,
  shiftBornFillCtaLabel,
  shiftBornFillStamp,
  type ShiftBornEventSnapshot,
} from './shiftBornEvents'

function snapshot(patch: Partial<ShiftBornEventSnapshot> = {}): ShiftBornEventSnapshot {
  return {
    status: 'in_progress',
    police_event_id: null,
    treatment_detail: null,
    treatment_notes: null,
    treated_count: 0,
    ...patch,
  }
}

describe('isShiftBornEventEmpty', () => {
  it('is empty when every shared field is blank', () => {
    expect(isShiftBornEventEmpty(snapshot())).toBe(true)
    expect(isShiftBornEventEmpty(snapshot({ police_event_id: '   ' }))).toBe(true)
  })

  it('is filled when any shared field has content', () => {
    expect(isShiftBornEventEmpty(snapshot({ police_event_id: '12' }))).toBe(false)
    expect(isShiftBornEventEmpty(snapshot({ treatment_detail: 'חילוץ' }))).toBe(false)
    expect(isShiftBornEventEmpty(snapshot({ treatment_notes: 'הערה' }))).toBe(false)
    expect(isShiftBornEventEmpty(snapshot({ treated_count: 1 }))).toBe(false)
    expect(isShiftBornEventEmpty(snapshot({ road_id: 'road-1' }))).toBe(false)
    expect(isShiftBornEventEmpty(snapshot({ location: 'צומת' }))).toBe(false)
    expect(isShiftBornEventEmpty(snapshot({ on_site_patrol: 'ניידת 4' }))).toBe(false)
    expect(isShiftBornEventEmpty(snapshot({ on_site_patrol: '   ' }))).toBe(true)
  })
})

describe('shiftBornFillStamp', () => {
  it('marks done events as completed only when פירוט הטיפול is filled', () => {
    expect(
      shiftBornFillStamp({
        ...snapshot({ status: 'done', police_event_id: '1', treatment_detail: 'חילוץ' }),
      }),
    ).toEqual({
      label: 'הושלם',
      tone: 'done',
    })
  })

  it('keeps missing פירוט הטיפול as pending — never סיימת לתעד / הושלם', () => {
    expect(shiftBornFillStamp(snapshot({ status: 'done', police_event_id: '1' }))).toEqual({
      label: 'ממתין לתיעוד',
      tone: 'pending',
    })
    expect(shiftBornFillStamp(snapshot())).toEqual({
      label: 'ממתין לתיעוד',
      tone: 'pending',
    })
  })

  it('marks non-empty open events as draft saved, like a regular event', () => {
    expect(shiftBornFillStamp(snapshot({ treatment_detail: 'טיפול' }))).toEqual({
      label: 'טיוטה נשמרה',
      tone: 'draft',
    })
  })
})

describe('cancelled shift-born events', () => {
  it('stamps a cancelled event plain בוטל, even with no פירוט הטיפול', () => {
    const stamp = { label: 'בוטל', tone: 'draft' }
    expect(shiftBornFillStamp(snapshot({ status: 'done', is_cancelled: true }))).toEqual(stamp)
    expect(shiftBornFillStamp(snapshot({ is_cancelled: true }))).toEqual(stamp)
  })

  it('stamps a cancelled event בוטל even when it also has פירוט הטיפול', () => {
    expect(
      shiftBornFillStamp(snapshot({ status: 'done', treatment_detail: 'חילוץ', is_cancelled: true })).label,
    ).toBe('בוטל')
  })

  it('leaves a not-cancelled event on its normal stamp', () => {
    expect(shiftBornFillStamp(snapshot({ is_cancelled: false })).label).toBe('ממתין לתיעוד')
    expect(shiftBornFillStamp(snapshot({ is_cancelled: null })).label).toBe('ממתין לתיעוד')
  })

  it('is closed in the mine inbox without פירוט הטיפול', () => {
    expect(mineShiftBornIsOpen({ status: 'done', treatment_detail: null, is_cancelled: true })).toBe(false)
    expect(mineShiftBornIsOpen({ status: 'in_progress', treatment_detail: '', is_cancelled: true })).toBe(false)
  })

  it('stays open when not cancelled', () => {
    expect(mineShiftBornIsOpen({ status: 'done', treatment_detail: null, is_cancelled: false })).toBe(true)
    expect(mineShiftBornIsOpen({ status: 'done', treatment_detail: null, is_cancelled: null })).toBe(true)
  })

  it('has no inbox call to action once cancelled', () => {
    expect(shiftBornFillCtaLabel(snapshot({ is_cancelled: true }))).toBeNull()
  })
})

describe('mineShiftBornIsOpen', () => {
  it('stays pending without פירוט הטיפול even when status is done', () => {
    expect(mineShiftBornIsOpen({ status: 'done', treatment_detail: null })).toBe(true)
    expect(mineShiftBornIsOpen({ status: 'done', treatment_detail: '  ' })).toBe(true)
  })

  it('closes only when treatment_detail is set and status is done', () => {
    expect(mineShiftBornIsOpen({ status: 'done', treatment_detail: 'חילוץ' })).toBe(false)
    expect(mineShiftBornIsOpen({ status: 'in_progress', treatment_detail: 'חילוץ' })).toBe(true)
  })
})

describe('eventLeadDisplayName', () => {
  it('hides אחמ״ש on shift-born events', () => {
    expect(eventLeadDisplayName('shift', 'עמרי')).toBeNull()
  })

  it('keeps the lead name on standalone events', () => {
    expect(eventLeadDisplayName('manual', 'עמרי')).toBe('עמרי')
    expect(eventLeadDisplayName('manual', '  ')).toBeNull()
  })
})

describe('lastSavedByLabel', () => {
  it('returns Hebrew last-saved copy', () => {
    expect(lastSavedByLabel('עמרי')).toBe('נשמר ע״י עמרי')
    expect(lastSavedByLabel(null)).toBeNull()
    expect(lastSavedByLabel('  ')).toBeNull()
  })
})

describe('eventTypeName', () => {
  it('appends (משמרת) next to the type on shift-born events', () => {
    expect(SHIFT_BORN_TYPE_MARK).toBe('(משמרת)')
    expect(eventTypeName('גרירה', 'shift')).toBe('גרירה (משמרת)')
    expect(eventTypeName('גרירה', 'manual')).toBe('גרירה')
    expect(eventTypeName('גרירה')).toBe('גרירה')
  })
})

describe('locked Hebrew errors', () => {
  it('keeps the approved stale-save and decrease copy', () => {
    expect(STALE_SAVE_MESSAGE).toBe('מישהו שמר לפניך — רעננו')
    expect(COUNT_DECREASE_BLOCKED).toBe('לא ניתן להקטין — קיימים אירועים שמולאו')
  })
})

describe('shiftBornBeforeShiftDate', () => {
  const today = '2026-11-03'

  it('is true only for a shift-born event dated after today', () => {
    expect(shiftBornBeforeShiftDate({ origin: 'shift', event_date: '2026-11-04' }, today)).toBe(true)
    expect(shiftBornBeforeShiftDate({ origin: 'shift', event_date: today }, today)).toBe(false)
    expect(shiftBornBeforeShiftDate({ origin: 'shift', event_date: '2026-11-01' }, today)).toBe(false)
    expect(shiftBornBeforeShiftDate({ origin: 'manual', event_date: '2026-11-04' }, today)).toBe(false)
  })

  it('reads the shift date over the event date, as the save RPC does', () => {
    expect(
      shiftBornBeforeShiftDate(
        { origin: 'shift', event_date: today, shift: { shift_date: '2026-11-05' } },
        today,
      ),
    ).toBe(true)
    expect(
      shiftBornBeforeShiftDate(
        { origin: 'shift', event_date: '2026-11-05', shift: { shift_date: today } },
        today,
      ),
    ).toBe(false)
  })
})

describe('shiftBornFillAccess', () => {
  const base = {
    canManage: false,
    onCrew: true,
    beforeShiftDate: false,
    done: false,
    crewEditExpired: false,
  }

  it('lets any crew member edit from the shift date on', () => {
    expect(shiftBornFillAccess(base)).toEqual({ readOnly: false, note: null })
  })

  it('shows crew the report read-only before the shift date, with the date rule', () => {
    expect(shiftBornFillAccess({ ...base, beforeShiftDate: true })).toEqual({
      readOnly: true,
      note: SHIFT_BORN_TOO_EARLY,
    })
  })

  it('locks a completed report for crew but not for a lead or admin', () => {
    expect(shiftBornFillAccess({ ...base, done: true }).readOnly).toBe(true)
    expect(shiftBornFillAccess({ ...base, done: true, canManage: true }).readOnly).toBe(false)
  })

  it('lets a lead or admin edit before the shift date', () => {
    expect(shiftBornFillAccess({ ...base, canManage: true, beforeShiftDate: true })).toEqual({
      readOnly: false,
      note: null,
    })
  })

  it('never offers the editor to a viewer the save RPC would refuse', () => {
    expect(shiftBornFillAccess({ ...base, onCrew: false }).readOnly).toBe(true)
  })
})

describe('shiftBornFillCtaLabel', () => {
  it('names the shared report, never "my" report', () => {
    expect(shiftBornFillCtaLabel(snapshot())).toBe('השלמת התיעוד')
    expect(shiftBornFillCtaLabel(snapshot({ location: 'מחלף שורק' }))).toBe('המשך התיעוד')
  })

  it('drops the CTA once the report is complete', () => {
    expect(
      shiftBornFillCtaLabel(snapshot({ status: 'done', treatment_detail: 'חילוץ' })),
    ).toBeNull()
  })
})

describe('save RPC messages', () => {
  it('keeps the server copy for the date and completed-report refusals', () => {
    expect(SHIFT_BORN_TOO_EARLY).toBe('ניתן לתעד החל מתאריך המשמרת.')
    expect(SHIFT_BORN_DONE_LOCKED).toBe('התיעוד כבר הושלם. רק אחמ״ש יכול לערוך.')
  })
})

describe('shiftBornFillAccess on a shift with hours', () => {
  const base = {
    canManage: false,
    onCrew: true,
    beforeShiftDate: false,
    done: false,
    crewEditExpired: false,
  }

  it('lets crew edit while the window is open, including a done event', () => {
    for (const phase of ['active', 'finishing'] as const) {
      expect(shiftBornFillAccess({ ...base, phase }).readOnly).toBe(false)
      expect(shiftBornFillAccess({ ...base, phase, done: true }).readOnly).toBe(false)
    }
  })

  it('keeps a planned shift read-only for crew until the new-event window opens', () => {
    expect(shiftBornFillAccess({ ...base, phase: 'planned' }).readOnly).toBe(true)
    expect(shiftBornFillAccess({ ...base, phase: 'planned', eventWindowOpen: false }).readOnly).toBe(true)
  })

  it('lets crew fill a planned shift once the new-event window is open', () => {
    expect(shiftBornFillAccess({ ...base, phase: 'planned', eventWindowOpen: true }).readOnly).toBe(false)
  })

  it('does not let the open window override an expired crew limit', () => {
    expect(
      shiftBornFillAccess({ ...base, phase: 'planned', eventWindowOpen: true, crewEditExpired: true }).readOnly,
    ).toBe(true)
  })

  it('keeps crew editing after the 48 hours while the 30 days are not over', () => {
    expect(shiftBornFillAccess({ ...base, phase: 'closed' }).readOnly).toBe(false)
    expect(shiftBornFillAccess({ ...base, phase: 'closed', done: true }).readOnly).toBe(false)
  })

  it('shows crew the report read-only once the 30 days are over', () => {
    expect(shiftBornFillAccess({ ...base, phase: 'closed', crewEditExpired: true }).readOnly).toBe(true)
  })

  it('shows crew the report read-only before the shift starts', () => {
    expect(shiftBornFillAccess({ ...base, phase: 'planned' }).readOnly).toBe(true)
  })

  it('keeps someone off the crew read-only while the window is open', () => {
    expect(shiftBornFillAccess({ ...base, onCrew: false, phase: 'active' }).readOnly).toBe(true)
    expect(shiftBornFillAccess({ ...base, onCrew: false, phase: 'finishing' }).readOnly).toBe(true)
  })

  it('keeps editing open for leads and admins after the window', () => {
    expect(shiftBornFillAccess({ ...base, canManage: true, phase: 'closed', done: true }).readOnly).toBe(false)
  })

  it('shows crew on a shift without hours read-only once the 30 days are over', () => {
    expect(shiftBornFillAccess({ ...base, phase: 'legacy', crewEditExpired: true }).readOnly).toBe(true)
  })

  it('keeps managers editing after the 30 days', () => {
    expect(
      shiftBornFillAccess({ ...base, canManage: true, phase: 'closed', crewEditExpired: true }).readOnly,
    ).toBe(false)
  })

  it('keeps the old rules for a shift without hours', () => {
    expect(shiftBornFillAccess({ ...base, phase: 'legacy', done: true }).readOnly).toBe(true)
    expect(shiftBornFillAccess({ ...base, phase: 'legacy' }).readOnly).toBe(false)
  })
})

describe('canReopenShiftBornEvent', () => {
  const doneCrew = {
    canManage: false,
    onCrew: true,
    phase: 'active',
    done: true,
    crewEditExpired: false,
  } as const

  it('never offers reopen on a cancelled event, even to leads and admins', () => {
    expect(canReopenShiftBornEvent({ ...doneCrew, cancelled: true })).toBe(false)
    expect(canReopenShiftBornEvent({ ...doneCrew, canManage: true, cancelled: true })).toBe(false)
  })

  it('offers reopen to crew on a done event inside the window', () => {
    expect(canReopenShiftBornEvent(doneCrew)).toBe(true)
    expect(canReopenShiftBornEvent({ ...doneCrew, phase: 'finishing' })).toBe(true)
  })

  it('offers reopen to crew after 48 hours while the 30 days are not over', () => {
    expect(canReopenShiftBornEvent({ ...doneCrew, phase: 'closed' })).toBe(true)
  })

  it('does not offer reopen to crew once the 30 days are over', () => {
    expect(
      canReopenShiftBornEvent({ ...doneCrew, phase: 'closed', crewEditExpired: true }),
    ).toBe(false)
  })

  it('does not offer reopen to crew before the shift starts or on a shift without hours', () => {
    expect(canReopenShiftBornEvent({ ...doneCrew, phase: 'planned' })).toBe(false)
    expect(canReopenShiftBornEvent({ ...doneCrew, phase: 'legacy' })).toBe(false)
  })

  it('offers reopen to crew in the 30 minutes before the start, when the event window is open', () => {
    expect(canReopenShiftBornEvent({ ...doneCrew, phase: 'planned', eventWindowOpen: true })).toBe(true)
    expect(canReopenShiftBornEvent({ ...doneCrew, phase: 'planned', eventWindowOpen: false })).toBe(false)
  })

  it('does not offer reopen on an event that is not done', () => {
    expect(canReopenShiftBornEvent({ ...doneCrew, done: false })).toBe(false)
  })

  it('does not offer reopen to someone outside the crew', () => {
    expect(canReopenShiftBornEvent({ ...doneCrew, onCrew: false })).toBe(false)
  })

  it('always offers reopen to leads and admins on a done event', () => {
    expect(canReopenShiftBornEvent({ ...doneCrew, canManage: true, phase: 'closed', crewEditExpired: true })).toBe(true)
  })
})

describe('shiftBornMediaWritable', () => {
  const base = {
    managerMayWrite: false,
    assigned: true,
    cancelled: false,
    canManage: false,
    crewEditExpired: false,
    hasHours: true,
    eventWindowOpen: true,
    beforeShiftDate: true,
  }

  it('on a shift with hours follows the event window, even the day before the shift date', () => {
    expect(shiftBornMediaWritable(base)).toBe(true)
    expect(shiftBornMediaWritable({ ...base, eventWindowOpen: false, beforeShiftDate: false })).toBe(false)
  })

  it('on a shift without hours keeps the shift-date rule', () => {
    const legacy = { ...base, hasHours: false, eventWindowOpen: false }
    expect(shiftBornMediaWritable({ ...legacy, beforeShiftDate: true })).toBe(false)
    expect(shiftBornMediaWritable({ ...legacy, beforeShiftDate: false })).toBe(true)
  })

  it('refuses people off the crew and cancelled events', () => {
    expect(shiftBornMediaWritable({ ...base, assigned: false })).toBe(false)
    expect(shiftBornMediaWritable({ ...base, cancelled: true })).toBe(false)
  })

  it('lets a manager in who is off the crew, before the window and long after it', () => {
    const manager = { ...base, managerMayWrite: true, assigned: false }
    expect(shiftBornMediaWritable({ ...manager, eventWindowOpen: false })).toBe(true)
    expect(shiftBornMediaWritable({ ...manager, eventWindowOpen: false, crewEditExpired: true })).toBe(true)
  })

  it('refuses crew after their edit time is over, but not leads and admins', () => {
    expect(shiftBornMediaWritable({ ...base, crewEditExpired: true })).toBe(false)
    expect(shiftBornMediaWritable({ ...base, crewEditExpired: true, canManage: true })).toBe(true)
  })
})
