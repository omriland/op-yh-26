import { describe, expect, it } from 'vitest'
import {
  EVENT_FILTERS,
  EVENT_STATUS_ORDER,
  AWAITING_LEAD_DETAILS_NOTE,
  CANCELLED_AWAITING_DOCUMENTATION_LABEL,
  cancelledEventStamp,
  cancelledStamp,
  eventStamp,
  eventStatusTrailSteps,
  leadEnteredStamp,
  leadKmPendingNote,
  mineInboxIsOpen,
  mineFillCtaLabel,
  mineParticipationStamp,
  overlayMissingKmOnDoneStamp,
  reportingDocumentationStamp,
  shiftStamp,
  splitRespondersByParticipation,
  withCancelledAwaitingDocumentation,
} from './status'

describe('shift status vocabulary', () => {
  it('labels logging progress, not a live-shift claim', () => {
    expect(shiftStamp('in_progress').label).toBe('ממתין לתיעוד')
    expect(shiftStamp('draft').label).toBe('תועד חלקית')
    expect(shiftStamp('closed').label).toBe('נסגרה')
  })

  it('shows a live shift that has not started as מתוכננת in draft ink', () => {
    expect(shiftStamp('in_progress', 'planned')).toEqual({ label: 'מתוכננת', tone: 'draft' })
  })

  it('keeps today stamps for legacy and already running shifts', () => {
    expect(shiftStamp('in_progress', 'legacy')).toEqual(shiftStamp('in_progress'))
    expect(shiftStamp('in_progress', 'active').label).toBe('ממתין לתיעוד')
    expect(shiftStamp('closed', 'closed').label).toBe('נסגרה')
  })
})

describe('event status vocabulary', () => {
  it('uses the approved Hebrew labels for each event status', () => {
    expect(eventStamp('draft').label).toBe('אירוע בהזנה')
    expect(eventStamp('in_progress').label).toBe('ממתין לתיעוד')
    expect(eventStamp('partial').label).toBe('תועד חלקית')
    expect(eventStamp('done').label).toBe('הושלם')
  })

  it('exposes filter chips with the same labels', () => {
    const byValue = Object.fromEntries(EVENT_FILTERS.map((row) => [row.value, row.label]))
    expect(byValue.draft).toBe('אירוע בהזנה')
    expect(byValue.in_progress).toBe('ממתין לתיעוד')
    expect(byValue.partial).toBe('תועד חלקית')
    expect(byValue.done).toBe('הושלם')
  })

  it('explains each status filter on hover, except הכול', () => {
    const byValue = Object.fromEntries(EVENT_FILTERS.map((row) => [row.value, row.tip]))
    expect(byValue.all).toBeUndefined()
    expect(byValue.in_progress).toBe('הוזן ע״י אחמ״ש וטרם תועד ע״י מתנדב')
    expect(byValue.partial).toBe(
      'חלק מהתיעוד הושלם. ממתין למתנדבים נוספים או לשעת סיום וק״מ מהאחמ״ש',
    )
    expect(byValue.done).toBe('אירוע סגור שתועד במלואו')
    expect(byValue.draft).toBe('טיוטה נשמרה ע״י אחמ״ש. טרם זמין למתנדב לתיעוד')
  })

  it('spells אחמ״ש and ק״מ with gershayim in every filter tip', () => {
    // These strings sat unrendered for months, which is how three spellings of
    // אחמ״ש drifted into two adjacent lines. Now that they are on screen, keep
    // them to the same typography rule as the rest of the app.
    for (const row of EVENT_FILTERS) {
      if (!row.tip) continue
      expect(row.tip).not.toMatch(/"/)
      expect(row.tip).not.toMatch(/!/)
      expect(row.tip).not.toMatch(/אחמש/)
    }
  })
})

describe('cancelled stamp while documentation is still open', () => {
  it('keeps waiting for documentation on a cancelled event', () => {
    expect(cancelledStamp(true)).toEqual({
      label: CANCELLED_AWAITING_DOCUMENTATION_LABEL,
      tone: 'draft',
    })
    expect(cancelledEventStamp(eventStamp('in_progress'), true).label).toBe(
      'בוטל, ממתין לתיעוד',
    )
  })

  it('stays בוטל when a cancelled event is no longer waiting for documentation', () => {
    expect(cancelledStamp().label).toBe('בוטל')
    expect(cancelledEventStamp(eventStamp('done'), true).label).toBe('בוטל')
    expect(cancelledEventStamp(eventStamp('partial'), true).label).toBe('בוטל')
  })

  it('leaves a non-cancelled stamp unchanged', () => {
    expect(cancelledEventStamp(eventStamp('in_progress'), false)).toEqual(eventStamp('in_progress'))
  })

  it('rewrites only the waiting label when the real status is already shown', () => {
    expect(withCancelledAwaitingDocumentation(eventStamp('in_progress'), true).label).toBe(
      'בוטל, ממתין לתיעוד',
    )
    expect(withCancelledAwaitingDocumentation(eventStamp('done'), true)).toEqual(eventStamp('done'))
    expect(withCancelledAwaitingDocumentation(eventStamp('in_progress'), false)).toEqual(
      eventStamp('in_progress'),
    )
  })
})

describe('splitRespondersByParticipation', () => {
  it('groups done, draft-saved, and waiting responders by name', () => {
    expect(
      splitRespondersByParticipation([
        { status: 'done', name: 'א' },
        { status: 'in_progress', name: 'ב' },
        { status: 'pending', name: 'ג' },
      ]),
    ).toEqual({ done: ['א'], draft: ['ב'], pending: ['ג'] })
  })
})

describe('eventStatusTrailSteps', () => {
  it('orders the four event statuses', () => {
    expect(EVENT_STATUS_ORDER).toEqual(['draft', 'in_progress', 'partial', 'done'])
  })

  it('marks past, current, and future around the active status', () => {
    const steps = eventStatusTrailSteps('partial')
    expect(steps.map((step) => step.phase)).toEqual(['past', 'past', 'current', 'future'])
    expect(steps[2]?.label).toBe('תועד חלקית')
    expect(steps[2]?.tone).toBe('partial')
  })

  it('marks the first step current when draft', () => {
    expect(eventStatusTrailSteps('draft').map((step) => step.phase)).toEqual([
      'current',
      'future',
      'future',
      'future',
    ])
  })

  it('marks all steps past or current when done', () => {
    expect(eventStatusTrailSteps('done').map((step) => step.phase)).toEqual([
      'past',
      'past',
      'past',
      'current',
    ])
  })

  it('keeps the last node on done but labels it חסר ק״מ when KM is missing', () => {
    const steps = eventStatusTrailSteps('done', { missingKm: true })
    expect(steps.map((step) => step.phase)).toEqual(['past', 'past', 'past', 'current'])
    expect(steps[3]).toMatchObject({
      status: 'done',
      label: 'חסר ק״מ',
      tone: 'alert',
      phase: 'current',
    })
    expect(steps.slice(0, 3).every((step) => step.tone !== 'alert')).toBe(true)
  })

  it('does not overlay חסר ק״מ when the trail is not yet הושלם', () => {
    const steps = eventStatusTrailSteps('partial', { missingKm: true })
    expect(steps[2]).toMatchObject({ label: 'תועד חלקית', tone: 'partial', phase: 'current' })
    expect(steps[3]).toMatchObject({ label: 'הושלם', tone: 'done', phase: 'future' })
  })
})

describe('reportingDocumentationStamp', () => {
  it('maps done + missing KM to red חסר ק״מ without inventing a status', () => {
    expect(reportingDocumentationStamp('done', true)).toEqual({
      label: 'חסר ק״מ',
      tone: 'alert',
    })
    expect(reportingDocumentationStamp('done', false)).toEqual({
      label: 'הושלם',
      tone: 'done',
    })
  })

  it('does not override earlier pipeline stamps even if KM is missing', () => {
    expect(reportingDocumentationStamp('partial', true)).toEqual(eventStamp('partial'))
    expect(reportingDocumentationStamp('in_progress', true)).toEqual(eventStamp('in_progress'))
  })

  it('overlays only a green הושלם stamp', () => {
    expect(overlayMissingKmOnDoneStamp({ label: 'הושלם', tone: 'done' }, true)).toEqual({
      label: 'חסר ק״מ',
      tone: 'alert',
    })
    expect(overlayMissingKmOnDoneStamp({ label: 'הושלם', tone: 'done' }, false)).toEqual({
      label: 'הושלם',
      tone: 'done',
    })
    expect(overlayMissingKmOnDoneStamp({ label: 'טיוטה נשמרה', tone: 'draft' }, true)).toEqual({
      label: 'טיוטה נשמרה',
      tone: 'draft',
    })
  })
})

describe('leadKmPendingNote', () => {
  it('notes that the lead has not logged KM when fill is done', () => {
    expect(leadKmPendingNote('done', null)).toBe('אחמ״ש טרם הזין ק״מ')
    expect(leadKmPendingNote('done', 0)).toBeNull()
    expect(leadKmPendingNote('done', 12)).toBeNull()
    expect(leadKmPendingNote('in_progress', null)).toBeNull()
    expect(leadKmPendingNote(null, null)).toBeNull()
  })

  it('never shows the lead-KM note on shift-origin events', () => {
    expect(leadKmPendingNote('done', null, 'shift')).toBeNull()
  })

  it('prefers ממתין לפרטים נוספים מאחמ״ש when lead done-gate fields are missing', () => {
    expect(leadKmPendingNote('done', 12, 'manual', true)).toBe(AWAITING_LEAD_DETAILS_NOTE)
    expect(leadKmPendingNote('done', null, 'manual', true)).toBe(AWAITING_LEAD_DETAILS_NOTE)
    expect(leadKmPendingNote('done', 12, 'shift', true)).toBeNull()
  })

  it('keeps done-without-KM events on ממתינים לתיעוד', () => {
    expect(mineInboxIsOpen('pending', null)).toBe(true)
    expect(mineInboxIsOpen('done', null)).toBe(true)
    expect(mineInboxIsOpen('done', 0)).toBe(false)
    expect(mineInboxIsOpen('done', 12)).toBe(false)
  })
})

describe('mineParticipationStamp', () => {
  it('shows סיימת לתעד when the responder finished and lead KM is missing', () => {
    expect(mineParticipationStamp('done', null)).toEqual({
      label: 'סיימת לתעד',
      tone: 'done',
    })
  })

  it('keeps הושלם once lead KM is entered', () => {
    expect(mineParticipationStamp('done', 0)).toEqual({ label: 'הושלם', tone: 'done' })
    expect(mineParticipationStamp('done', 12)).toEqual({ label: 'הושלם', tone: 'done' })
  })

  it('shows תועד חלקית when the responder finished but the lead still owes details', () => {
    expect(mineParticipationStamp('done', 12, { missingLeadDetails: true })).toEqual({
      label: 'תועד חלקית',
      tone: 'partial',
    })
  })

  it('does not treat another responder’s open fill as the viewer’s problem', () => {
    expect(mineParticipationStamp('done', 12, { missingLeadDetails: false })).toEqual({
      label: 'הושלם',
      tone: 'done',
    })
  })
})

describe('leadEnteredStamp', () => {
  it('is a green stamp with the singular caption for one open volunteer', () => {
    expect(leadEnteredStamp(1)).toEqual({
      label: 'הוזן בהצלחה',
      tone: 'done',
      caption: 'ממתין למתנדב',
    })
  })

  it('names the count when several volunteers are still open', () => {
    expect(leadEnteredStamp(3).caption).toBe('ממתין ל־3 מתנדבים')
  })

  it('uses no em dash in its copy', () => {
    for (const count of [1, 2]) {
      const stamp = leadEnteredStamp(count)
      expect(`${stamp.label}${stamp.caption}`).not.toContain('\u2014')
    }
  })
})

describe('mineFillCtaLabel', () => {
  const now = new Date('2026-11-29T16:00:00.000Z')

  it('offers an edit while the 12 hours are still open', () => {
    expect(
      mineFillCtaLabel('done', {
        finalizedAt: '2026-11-29T10:00:00.000Z',
        eventCancelled: false,
        now,
      }),
    ).toBe('עריכת הדיווח')
  })

  it('offers nothing once the 12 hours have passed', () => {
    expect(
      mineFillCtaLabel('done', {
        finalizedAt: '2026-11-29T03:00:00.000Z',
        eventCancelled: false,
        now,
      }),
    ).toBeNull()
  })

  it('offers nothing for a finished report that has no clock', () => {
    expect(
      mineFillCtaLabel('done', {
        finalizedAt: null,
        eventCancelled: false,
        now,
      }),
    ).toBeNull()
  })
})
