import { describe, expect, it } from 'vitest'
import {
  odometerUnitForReport,
  odometerUnitOf,
} from '../../supabase/functions/_shared/odometerUnit'

const milesVehicle = { plate: '1234567', odometer_unit: 'mi' }

describe('odometerUnitOf', () => {
  it('counts km unless the vehicle clearly counts miles', () => {
    expect(odometerUnitOf('mi')).toBe('mi')
    expect(odometerUnitOf('km')).toBe('km')
    expect(odometerUnitOf(undefined)).toBe('km')
    expect(odometerUnitOf('miles')).toBe('km')
  })
})

describe('odometerUnitForReport', () => {
  it('follows the vehicle while the report is open', () => {
    const openReport = { status: 'in_progress', plate: '1234567', odometer_unit: 'km' }
    expect(odometerUnitForReport(milesVehicle, openReport)).toBe('mi')
  })

  it('keeps the unit a finished report was typed in', () => {
    const finishedReport = { status: 'done', plate: '1234567', odometer_unit: 'km' }
    expect(odometerUnitForReport(milesVehicle, finishedReport)).toBe('km')
  })

  it('follows another vehicle picked in a finished report', () => {
    const finishedReport = { status: 'done', plate: '7654321', odometer_unit: 'km' }
    expect(odometerUnitForReport(milesVehicle, finishedReport)).toBe('mi')
  })
})
