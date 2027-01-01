import { describe, expect, it } from 'vitest'
import { shiftStatusFromDraft, validateShiftSave, type ShiftFormDraft } from './shiftForm'

const reversedReadings: ShiftFormDraft = {
  id: 's1',
  status: 'in_progress',
  shift_date: '2026-08-11',
  shift_kind: 'morning',
  vehicle_type: 'personal',
  personal_vehicle_id: 'v1',
  responder_ids: ['r1'],
  event_ids: [],
  odometer_start: 200,
  odometer_end: 100,
  total_km: null,
  notes: '',
  event_type_counts: [],
  treated_vehicle_counts: [],
  cancelled_count: 0,
  start_time: '07:00',
  end_time: '15:00',
  is_legacy: false,
}

describe('validateShiftSave reading order', () => {
  it('reports a reversed pair when the readings are sent', () => {
    const fields = validateShiftSave(reversedReadings).map((row) => row.field)
    expect(fields).toContain('odometer_end')
  })

  it('ignores a reversed pair when the readings are not sent', () => {
    const fields = validateShiftSave(reversedReadings, { canEditOdometer: false }).map(
      (row) => row.field,
    )
    expect(fields).not.toContain('odometer_end')
  })
})

describe('shiftStatusFromDraft without kilometres', () => {
  const nightShift: ShiftFormDraft = {
    ...reversedReadings,
    vehicle_type: 'patrol_center',
    personal_vehicle_id: null,
    odometer_start: null,
    odometer_end: null,
    start_time: '23:00',
    end_time: '07:00',
  }
  const doneEvent = {
    status: 'done' as const,
    police_event_id: '1',
    treatment_detail: null,
    treatment_notes: null,
    treated_count: 0,
  }

  it('closes a ניידת shift only after its typed hours end, on the next day here', () => {
    expect(shiftStatusFromDraft(nightShift, [doneEvent], new Date('2026-08-12T03:59:00Z'))).toBe('draft')
    expect(shiftStatusFromDraft(nightShift, [doneEvent], new Date('2026-08-12T04:00:00Z'))).toBe('closed')
  })

  it('follows the vehicle chosen in the form', () => {
    expect(
      shiftStatusFromDraft(
        { ...nightShift, vehicle_type: 'personal' },
        [doneEvent],
        new Date('2026-08-13T00:00:00Z'),
      ),
    ).toBe('draft')
  })

  it('works while the date or the hours are still empty', () => {
    expect(shiftStatusFromDraft({ ...nightShift, shift_date: '' }, [doneEvent])).toBe('closed')
    expect(shiftStatusFromDraft({ ...nightShift, start_time: '', end_time: '' }, [doneEvent])).toBe('closed')
  })

  it.each(['2', '23', '23:6', '99:99'])('treats the half-typed hour %s as no hours yet', (typed) => {
    expect(shiftStatusFromDraft({ ...nightShift, start_time: typed }, [doneEvent])).toBe('closed')
    expect(shiftStatusFromDraft({ ...nightShift, end_time: typed }, [doneEvent])).toBe('closed')
  })
})
