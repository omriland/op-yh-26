import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  milesToKm,
  odometerFieldLabels,
  odometerReadingsInKm,
  shiftOdometerUnit,
  tripKm,
  type SavedShiftOdometer,
} from './odometerUnit'

describe('milesToKm', () => {
  it.each([
    [0, 0],
    [1, 2],
    [30, 48],
    [50, 81],
    [55, 89],
    [84210, 135578],
  ])('%s miles are %s km', (miles, km) => {
    expect(milesToKm(miles)).toBe(km)
  })

  it('uses the same factor as the database', () => {
    const migration = readFileSync(
      resolve(import.meta.dirname, '../../supabase/migrations/20261228090000_vehicle_odometer_unit.sql'),
      'utf8',
    )
    const databaseFactor = Number(/round\(\(p_end - p_start\) \* ([\d.]+)\)/.exec(migration)?.[1])
    expect(milesToKm(1000)).toBe(databaseFactor * 1000)
  })
})

describe('tripKm', () => {
  it('rounds the trip, not each reading', () => {
    expect(tripKm(84210, 84240, 'mi')).toBe(48)
    expect(tripKm(1, 2, 'mi')).toBe(2)
  })

  it('leaves a km trip as it is', () => {
    expect(tripKm(100, 130.5, 'km')).toBe(30.5)
  })

  it('is empty without both readings', () => {
    expect(tripKm(null, 100, 'mi')).toBeNull()
    expect(tripKm(100, null, 'km')).toBeNull()
  })
})

describe('odometerReadingsInKm', () => {
  it('converts both readings so that their difference is the trip', () => {
    expect(odometerReadingsInKm(84210, 84240, 'mi')).toEqual({ start: 135578, end: 135626 })
  })

  it('keeps km readings exactly as saved', () => {
    expect(odometerReadingsInKm(84210, 84240, 'km')).toEqual({ start: 84210, end: 84240 })
  })

  it('converts the one reading there is', () => {
    expect(odometerReadingsInKm(100, null, 'mi')).toEqual({ start: 161, end: null })
    expect(odometerReadingsInKm(null, 100, 'mi')).toEqual({ start: null, end: 161 })
  })
})

describe('odometerFieldLabels', () => {
  it('names miles only for a miles vehicle', () => {
    expect(odometerFieldLabels('km')).toEqual({ start: 'מד אוץ התחלה', end: 'מד אוץ סיום' })
    expect(odometerFieldLabels('mi')).toEqual({
      start: 'מד אוץ התחלה (מייל)',
      end: 'מד אוץ סיום (מייל)',
    })
  })
})

describe('shiftOdometerUnit', () => {
  const savedInKm: SavedShiftOdometer = {
    vehicle_type: 'personal',
    personal_vehicle_id: 'ford',
    odometer_start: 100,
    odometer_end: 155,
    odometer_unit: 'km',
  }
  const draft = {
    vehicle_type: 'personal',
    personal_vehicle_id: 'ford',
    odometer_start: 100,
    odometer_end: 155,
  }

  it('follows the private car on a new shift', () => {
    expect(shiftOdometerUnit(draft, 'mi', null)).toBe('mi')
  })

  it('keeps the unit of a documented shift after its car was changed to miles', () => {
    expect(shiftOdometerUnit(draft, 'mi', savedInKm)).toBe('km')
  })

  it('follows the car until both readings are saved', () => {
    expect(shiftOdometerUnit(draft, 'mi', { ...savedInKm, odometer_end: null })).toBe('mi')
  })

  it('follows another car', () => {
    expect(shiftOdometerUnit({ ...draft, personal_vehicle_id: 'fiat' }, 'mi', savedInKm)).toBe('mi')
  })

  it('is km for a patrol car', () => {
    const patrol = { ...draft, vehicle_type: 'patrol_north', personal_vehicle_id: null }
    expect(shiftOdometerUnit(patrol, null, { ...savedInKm, odometer_unit: 'mi' })).toBe('km')
  })

  it('keeps the saved unit while the car is still loading', () => {
    const waiting = { ...savedInKm, odometer_end: null, odometer_unit: 'mi' as const }
    expect(shiftOdometerUnit(draft, null, waiting)).toBe('mi')
  })
})
