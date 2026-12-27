import { describe, expect, it } from 'vitest'
import { adminVehicleFields, changedOdometerUnit, savedUnitAfterFailedSave } from './adminUsers'

describe('adminVehicleFields', () => {
  it('saves the unit the admin chose', () => {
    expect(
      adminVehicleFields({ plate_number: '1234567', model: ' פורד ', odometer_unit: 'mi' }),
    ).toEqual({ plate_number: '12-345-67', model: 'פורד', archived: false, odometer_unit: 'mi' })
  })

  const savedVehicle = {
    plate_number: '1234567',
    model: 'פורד',
    odometer_unit: 'km' as const,
    saved_odometer_unit: 'km' as const,
  }

  it('leaves the saved unit alone when the admin did not change it', () => {
    expect(adminVehicleFields(savedVehicle)).not.toHaveProperty('odometer_unit')
  })

  it('sends the unit of a saved vehicle once the admin changed it', () => {
    expect(adminVehicleFields({ ...savedVehicle, odometer_unit: 'mi' })).toHaveProperty(
      'odometer_unit',
      'mi',
    )
  })
})

describe('changedOdometerUnit', () => {
  it('gives the new unit to an archived vehicle too, and nothing when it was put back', () => {
    expect(changedOdometerUnit({ odometer_unit: 'mi', saved_odometer_unit: 'km' })).toEqual({
      odometer_unit: 'mi',
    })
    expect(changedOdometerUnit({ odometer_unit: 'km', saved_odometer_unit: 'km' })).toEqual({})
  })
})

describe('savedUnitAfterFailedSave', () => {
  it('sends the unit again when the admin puts it back after a save that failed midway', () => {
    const afterFailure = savedUnitAfterFailedSave({ odometer_unit: 'mi', saved_odometer_unit: 'km' })
    expect(
      changedOdometerUnit({ odometer_unit: 'km', saved_odometer_unit: afterFailure }),
    ).toEqual({ odometer_unit: 'km' })
  })

  it('still sends nothing for a unit the admin never touched', () => {
    const afterFailure = savedUnitAfterFailedSave({ odometer_unit: 'km', saved_odometer_unit: 'km' })
    expect(
      changedOdometerUnit({ odometer_unit: 'km', saved_odometer_unit: afterFailure }),
    ).toEqual({})
  })
})
