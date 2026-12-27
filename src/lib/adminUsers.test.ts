import { describe, expect, it } from 'vitest'
import { adminVehicleFields } from './adminUsers'

describe('adminVehicleFields', () => {
  it('saves the unit the admin chose', () => {
    expect(
      adminVehicleFields({ plate_number: '1234567', model: ' פורד ', odometer_unit: 'mi' }),
    ).toEqual({ plate_number: '12-345-67', model: 'פורד', archived: false, odometer_unit: 'mi' })
  })

  const savedVehicle = {
    id: 'vehicle-1',
    plate_number: '1234567',
    model: 'פורד',
    odometer_unit: 'km' as const,
  }

  it('leaves the saved unit alone when the admin did not change it', () => {
    expect(adminVehicleFields(savedVehicle)).not.toHaveProperty('odometer_unit')
  })

  it('sends the unit of a saved vehicle once the admin chose one, even the same one again', () => {
    expect(adminVehicleFields({ ...savedVehicle, odometer_unit_changed: true })).toHaveProperty(
      'odometer_unit',
      'km',
    )
  })
})
