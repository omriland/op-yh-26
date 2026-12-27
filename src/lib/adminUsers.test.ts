import { describe, expect, it } from 'vitest'
import { adminVehicleFields } from './adminUsers'

describe('adminVehicleFields', () => {
  it('saves the unit the admin chose', () => {
    expect(
      adminVehicleFields({ plate_number: '1234567', model: ' פורד ', odometer_unit: 'mi' }),
    ).toEqual({ plate_number: '12-345-67', model: 'פורד', archived: false, odometer_unit: 'mi' })
  })
})
