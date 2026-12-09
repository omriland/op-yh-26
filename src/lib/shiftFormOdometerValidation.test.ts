import { describe, expect, it } from 'vitest'
import { validateShiftSave, type ShiftFormDraft } from './shiftForm'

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
