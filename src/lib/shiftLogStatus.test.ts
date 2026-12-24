import { describe, expect, it } from 'vitest'
import type { ShiftBornEventSnapshot } from './shiftBornEvents'
import { deriveShiftLogStatus, isShiftOdometerOptional, offersOptionalOdometer, shiftRecordLogStatus } from './shiftLogStatus'

function event(over: Partial<ShiftBornEventSnapshot> = {}): ShiftBornEventSnapshot {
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

describe('deriveShiftLogStatus', () => {
  it('is open (in_progress) when nothing has been logged, even if empty events exist', () => {
    expect(
      deriveShiftLogStatus({
        vehicle_type: 'personal',
        odometer_start: null,
        odometer_end: null,
        events: [],
      }),
    ).toBe('in_progress')
    expect(
      deriveShiftLogStatus({
        vehicle_type: 'personal',
        odometer_start: null,
        odometer_end: null,
        events: [event(), event()],
      }),
    ).toBe('in_progress')
  })

  it('becomes תועד חלקית when a responder starts the odometer or an event', () => {
    expect(
      deriveShiftLogStatus({
        vehicle_type: 'personal',
        odometer_start: 100,
        odometer_end: null,
        events: [],
      }),
    ).toBe('draft')
    expect(
      deriveShiftLogStatus({
        vehicle_type: 'personal',
        odometer_start: null,
        odometer_end: null,
        events: [event({ treatment_detail: 'חילוץ' })],
      }),
    ).toBe('draft')
    expect(
      deriveShiftLogStatus({
        vehicle_type: 'personal',
        odometer_start: 100,
        odometer_end: 140,
        events: [event()],
      }),
    ).toBe('draft')
  })

  it('closes only when both odometers and every event are done', () => {
    expect(
      deriveShiftLogStatus({
        vehicle_type: 'personal',
        odometer_start: 100,
        odometer_end: 140,
        events: [],
      }),
    ).toBe('closed')
    expect(
      deriveShiftLogStatus({
        vehicle_type: 'personal',
        odometer_start: 100,
        odometer_end: 100,
        events: [event({ status: 'done', location: 'איילון' })],
      }),
    ).toBe('closed')
    expect(
      deriveShiftLogStatus({
        vehicle_type: 'personal',
        odometer_start: 100,
        odometer_end: 140,
        events: [
          event({ status: 'done', location: 'א' }),
          event({ status: 'in_progress', location: 'ב' }),
        ],
      }),
    ).toBe('draft')
  })
})

describe('isShiftOdometerOptional', () => {
  it('is optional in a ניידת and required in a private car or an unknown vehicle', () => {
    expect(isShiftOdometerOptional('patrol_north')).toBe(true)
    expect(isShiftOdometerOptional('patrol_center')).toBe(true)
    expect(isShiftOdometerOptional('personal')).toBe(false)
    expect(isShiftOdometerOptional(null)).toBe(false)
  })
})

describe('a ניידת shift without kilometres', () => {
  const done = event({ status: 'done', location: 'איילון' })
  const withoutKm = { odometer_start: null, odometer_end: null }

  it.each(['patrol_north', 'patrol_center'] as const)('closes once every event is done (%s)', (vehicle_type) => {
    expect(deriveShiftLogStatus({ vehicle_type, ...withoutKm, events: [done, done] })).toBe('closed')
  })

  it('closes with only one of the two readings', () => {
    expect(
      deriveShiftLogStatus({
        vehicle_type: 'patrol_north',
        odometer_start: 100,
        odometer_end: null,
        events: [done],
      }),
    ).toBe('closed')
  })

  it('stays תועד חלקית while one event is still open', () => {
    expect(
      deriveShiftLogStatus({ vehicle_type: 'patrol_north', ...withoutKm, events: [done, event()] }),
    ).toBe('draft')
  })

  it('still needs both readings when it has no events', () => {
    const shift = { vehicle_type: 'patrol_center' as const, events: [] }
    expect(deriveShiftLogStatus({ ...shift, ...withoutKm })).toBe('in_progress')
    expect(deriveShiftLogStatus({ ...shift, odometer_start: 100, odometer_end: null })).toBe('draft')
    expect(deriveShiftLogStatus({ ...shift, odometer_start: 100, odometer_end: 140 })).toBe('closed')
  })

  it('does not close a private-car shift', () => {
    expect(deriveShiftLogStatus({ vehicle_type: 'personal', ...withoutKm, events: [done] })).toBe('draft')
  })
})

describe('a ניידת shift whose hours are still running', () => {
  const done = event({ status: 'done', location: 'איילון' })
  const shift = {
    vehicle_type: 'patrol_north' as const,
    odometer_start: null,
    odometer_end: null,
    ends_at: '2026-12-24T13:00:00Z',
    born_events: [done],
  }

  it('waits for the end of the shift, because more events may come', () => {
    expect(shiftRecordLogStatus(shift, new Date('2026-12-24T12:59:59Z'))).toBe('draft')
    expect(shiftRecordLogStatus(shift, new Date('2026-12-24T13:00:00Z'))).toBe('closed')
  })

  it('waits also when only one reading is in', () => {
    expect(
      shiftRecordLogStatus({ ...shift, odometer_start: 100 }, new Date('2026-12-24T12:00:00Z')),
    ).toBe('draft')
  })

  it.each(['patrol_north', 'personal'] as const)(
    'closes before the end when both readings are in (%s)',
    (vehicle_type) => {
      expect(
        shiftRecordLogStatus(
          { ...shift, vehicle_type, odometer_start: 100, odometer_end: 140 },
          new Date('2026-12-24T12:00:00Z'),
        ),
      ).toBe('closed')
    },
  )

  it('has nothing to wait for on a shift without hours', () => {
    expect(shiftRecordLogStatus({ ...shift, ends_at: null })).toBe('closed')
  })
})

describe('offersOptionalOdometer', () => {
  const now = new Date('2026-12-24T12:00:00Z')
  const closedWithoutKm = {
    vehicle_type: 'patrol_north' as const,
    shift_date: '2026-12-23',
    ends_at: '2026-12-23T13:00:00Z',
    odometer_start: null,
    odometer_end: null,
    born_events: [event({ status: 'done', location: 'איילון' })],
  }

  it('is offered on a ניידת shift that closed without a reading', () => {
    expect(offersOptionalOdometer(closedWithoutKm, now)).toBe(true)
    expect(offersOptionalOdometer({ ...closedWithoutKm, odometer_start: 100 }, now)).toBe(true)
  })

  it('is not offered once both readings are in', () => {
    expect(
      offersOptionalOdometer({ ...closedWithoutKm, odometer_start: 100, odometer_end: 140 }, now),
    ).toBe(false)
  })

  it('is not offered while the shift is still open for logging', () => {
    expect(offersOptionalOdometer({ ...closedWithoutKm, born_events: [event()] }, now)).toBe(false)
  })

  it('ends with the 30 days the crew can edit', () => {
    const old = { ...closedWithoutKm, shift_date: '2026-11-20', ends_at: '2026-11-20T13:00:00Z' }
    expect(offersOptionalOdometer(old, now)).toBe(false)
  })
})
