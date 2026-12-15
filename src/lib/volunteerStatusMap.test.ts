import { describe, expect, it } from 'vitest'
import { mapOutsideStatus } from '../../supabase/functions/_shared/volunteerStatusMap'

describe('mapOutsideStatus', () => {
  it.each([
    ['עצמאי', 'active_volunteer'],
    ['חניכה בסיסית', 'basic_training'],
    ['חניכה טלפונית', 'phone_training'],
    ['חניכה ברכב פרטי', 'personal_vehicle_training'],
    ['לא פעיל זמנית', 'temporarily_inactive'],
    ['עזב/פרש', 'left'],
  ])('maps %s to %s', (outside, expected) => {
    expect(mapOutsideStatus(outside, false)).toEqual({ kind: 'set', status: expected })
  })

  it('marks טכני as technical, never set', () => {
    expect(mapOutsideStatus('טכני', false)).toEqual({ kind: 'technical' })
  })

  it('gives shifts_only for עצמאי with the shifts_only flag', () => {
    expect(mapOutsideStatus('עצמאי', true)).toEqual({ kind: 'set', status: 'shifts_only' })
  })

  it.each([
    ['חניכה בסיסית', 'basic_training'],
    ['חניכה טלפונית', 'phone_training'],
    ['חניכה ברכב פרטי', 'personal_vehicle_training'],
  ])('keeps %s as a training value when shifts_only is true', (outside, expected) => {
    expect(mapOutsideStatus(outside, true)).toEqual({ kind: 'set', status: expected })
  })

  it('does not apply shifts_only to inactive or left', () => {
    expect(mapOutsideStatus('לא פעיל זמנית', true)).toEqual({ kind: 'set', status: 'temporarily_inactive' })
    expect(mapOutsideStatus('עזב/פרש', true)).toEqual({ kind: 'set', status: 'left' })
  })

  it('returns keep and the value for an unknown status, not active_volunteer', () => {
    expect(mapOutsideStatus('סטטוס חדש', false)).toEqual({ kind: 'keep', unknownValue: 'סטטוס חדש' })
    expect(mapOutsideStatus('סטטוס חדש', true)).toEqual({ kind: 'keep', unknownValue: 'סטטוס חדש' })
  })

  it('trims the outside value before mapping', () => {
    expect(mapOutsideStatus('  עצמאי ', false)).toEqual({ kind: 'set', status: 'active_volunteer' })
  })

  it('treats an empty status as unknown', () => {
    expect(mapOutsideStatus('', false).kind).toBe('keep')
  })
})
