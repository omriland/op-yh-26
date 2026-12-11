import { describe, expect, it } from 'vitest'
import { PERSONAL_CAR_ODOMETER_ADMIN_ONLY, canEditShiftOdometer } from './shiftOdometerAccess'

describe('canEditShiftOdometer on a private car', () => {
  it('refuses a shift lead', () => {
    expect(canEditShiftOdometer({ roles: ['shift_lead'], vehicleType: 'personal' })).toBe(false)
  })

  it('refuses a volunteer', () => {
    expect(canEditShiftOdometer({ roles: ['responder'], vehicleType: 'personal' })).toBe(false)
  })

  it('lets a מנהל משמרות through, who is also an אחמ״ש and a מתנדב', () => {
    expect(
      canEditShiftOdometer({
        roles: ['shift_manager', 'shift_lead', 'responder'],
        vehicleType: 'personal',
      }),
    ).toBe(true)
  })

  it('still refuses a shift lead who is not a מנהל משמרות', () => {
    expect(
      canEditShiftOdometer({ roles: ['shift_lead', 'responder'], vehicleType: 'personal' }),
    ).toBe(false)
  })

  it('lets an admin, a super admin and a lead who is also admin through', () => {
    expect(canEditShiftOdometer({ roles: ['admin'], vehicleType: 'personal' })).toBe(true)
    expect(canEditShiftOdometer({ roles: ['super_admin'], vehicleType: 'personal' })).toBe(true)
    expect(canEditShiftOdometer({ roles: ['shift_lead', 'admin'], vehicleType: 'personal' })).toBe(true)
  })
})

describe('canEditShiftOdometer on a patrol car', () => {
  it('does not apply the rule to patrol cars', () => {
    expect(canEditShiftOdometer({ roles: ['shift_lead'], vehicleType: 'patrol_north' })).toBe(true)
    expect(canEditShiftOdometer({ roles: ['responder'], vehicleType: 'patrol_center' })).toBe(true)
  })
})

describe('PERSONAL_CAR_ODOMETER_ADMIN_ONLY', () => {
  it('is the exact sentence used as hint and server error', () => {
    expect(PERSONAL_CAR_ODOMETER_ADMIN_ONLY).toBe(
      'ברכב פרטי רק מנהל או מנהל משמרות מעדכנים את מד האוץ.',
    )
  })
})
