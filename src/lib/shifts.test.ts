import { describe, expect, it } from 'vitest'
import {
  canDocumentShift,
  isShiftFuture,
  isShiftPendingLog,
  SHIFT_LIST_SELECT,
} from './shifts'

describe('SHIFT_LIST_SELECT embeds', () => {
  it('hints both profile FKs so PostgREST does not return 300', () => {
    expect(SHIFT_LIST_SELECT).toContain('profiles!shifts_shift_lead_id_fkey')
    expect(SHIFT_LIST_SELECT).toContain('profiles!shifts_last_saved_by_fkey')
    expect(SHIFT_LIST_SELECT).not.toMatch(/shift_lead:profiles\(/)
  })
})

describe('isShiftFuture', () => {
  it('is true only after today', () => {
    expect(isShiftFuture('2026-08-17', '2026-08-16')).toBe(true)
    expect(isShiftFuture('2026-08-16', '2026-08-16')).toBe(false)
    expect(isShiftFuture('2026-08-15', '2026-08-16')).toBe(false)
  })
})

describe('canDocumentShift', () => {
  const today = '2026-08-16'

  it('lets a lead document a future shift', () => {
    expect(
      canDocumentShift({
        shiftDate: '2026-08-20',
        canManageLead: true,
        today,
      }),
    ).toBe(true)
  })

  it('lets a responder document today or earlier, not a future shift', () => {
    expect(
      canDocumentShift({
        shiftDate: today,
        canManageLead: false,
        today,
      }),
    ).toBe(true)
    expect(
      canDocumentShift({
        shiftDate: '2026-08-10',
        canManageLead: false,
        today,
      }),
    ).toBe(true)
    expect(
      canDocumentShift({
        shiftDate: '2026-08-20',
        canManageLead: false,
        today,
      }),
    ).toBe(false)
  })
})

describe('isShiftPendingLog', () => {
  const today = '2026-08-16'

  it('is true for a past or today shift missing an odometer', () => {
    expect(
      isShiftPendingLog({ shift_date: today, odometer_start: null, odometer_end: null }, today),
    ).toBe(true)
    expect(
      isShiftPendingLog({ shift_date: '2026-08-10', odometer_start: 100, odometer_end: null }, today),
    ).toBe(true)
  })

  it('is false when the stored status is already closed', () => {
    expect(
      isShiftPendingLog(
        { shift_date: '2026-08-10', status: 'closed', odometer_start: 100, odometer_end: 140 },
        today,
      ),
    ).toBe(false)
  })

  it('stays pending when odometers are in but a born event is still open', () => {
    expect(
      isShiftPendingLog(
        {
          shift_date: '2026-08-10',
          odometer_start: 100,
          odometer_end: 140,
          born_events: [
            {
              id: 'e1',
              event_date: '2026-08-10',
              police_event_id: '1',
              status: 'in_progress',
              treatment_detail: 'חילוץ',
              treatment_notes: null,
              road_id: null,
              location: 'איילון',
              emergency_means: false,
              event_type: { name: 'תקוע' },
              last_saved: null,
              treated: [],
            },
          ],
        },
        today,
      ),
    ).toBe(true)
  })

  it.each([
    ['patrol_north', null, false],
    ['patrol_north', '2999-01-01T00:00:00Z', true],
    ['personal', null, true],
  ] as const)('no kilometres, every event done, %s ending %s: pending is %s', (vehicle_type, ends_at, pending) => {
    expect(
      isShiftPendingLog(
        {
          shift_date: '2026-08-10',
          vehicle_type,
          ends_at,
          odometer_start: null,
          odometer_end: null,
          born_events: [
            {
              id: 'e1',
              event_date: '2026-08-10',
              police_event_id: '1',
              status: 'done',
              treatment_detail: 'חילוץ',
              treatment_notes: null,
              road_id: null,
              location: 'איילון',
              emergency_means: false,
              event_type: { name: 'תקוע' },
              last_saved: null,
              treated: [],
            },
          ],
        },
        today,
      ),
    ).toBe(pending)
  })

  it('ignores future shifts', () => {
    expect(
      isShiftPendingLog({ shift_date: '2026-08-20', odometer_start: null, odometer_end: null }, today),
    ).toBe(false)
  })
})
