import { describe, expect, it } from 'vitest'
import {
  highestRole,
  highestRoleLabel,
  impliedAssignableRoles,
  isAssignableRoleLocked,
  roleLabel,
  toggleAssignableRole,
  withImpliedAssignableRoles,
} from './appRoles'

describe('highestRole', () => {
  it('returns super_admin over admin and below', () => {
    expect(highestRole(['responder', 'admin', 'super_admin'])).toBe('super_admin')
  })

  it('returns admin over shift_lead and responder', () => {
    expect(highestRole(['responder', 'shift_lead', 'admin'])).toBe('admin')
  })

  it('returns shift_lead over responder', () => {
    expect(highestRole(['responder', 'shift_lead'])).toBe('shift_lead')
  })

  it('returns responder when that is the only role', () => {
    expect(highestRole(['responder'])).toBe('responder')
  })

  it('returns null when there are no roles', () => {
    expect(highestRole([])).toBeNull()
  })
})

describe('highestRoleLabel', () => {
  it('labels super_admin as מנהל־על', () => {
    expect(highestRoleLabel(['admin', 'super_admin'])).toBe('מנהל־על')
  })

  it('labels the highest assignable role', () => {
    expect(highestRoleLabel(['responder', 'shift_lead'])).toBe('אחמ״ש')
    expect(highestRoleLabel(['admin'])).toBe('מנהל')
    expect(highestRoleLabel(['responder'])).toBe('מתנדב')
  })
})

describe('impliedAssignableRoles', () => {
  it('includes every role below the selected one', () => {
    expect(impliedAssignableRoles('admin')).toEqual([
      'admin',
      'shift_manager',
      'shift_lead',
      'responder',
    ])
    expect(impliedAssignableRoles('shift_lead')).toEqual(['shift_lead', 'responder'])
    expect(impliedAssignableRoles('responder')).toEqual(['responder'])
  })
})

describe('isAssignableRoleLocked', () => {
  it('locks lower roles when a higher one is selected', () => {
    expect(isAssignableRoleLocked(['admin'], 'shift_lead')).toBe(true)
    expect(isAssignableRoleLocked(['admin'], 'responder')).toBe(true)
    expect(isAssignableRoleLocked(['shift_lead', 'responder'], 'responder')).toBe(true)
  })

  it('does not lock the highest selected assignable role', () => {
    expect(isAssignableRoleLocked(['admin', 'shift_lead', 'responder'], 'admin')).toBe(false)
    expect(isAssignableRoleLocked(['shift_lead', 'responder'], 'shift_lead')).toBe(false)
    expect(isAssignableRoleLocked(['responder'], 'responder')).toBe(false)
  })
})

describe('toggleAssignableRole', () => {
  it('checking אחמ״ש also checks כונן', () => {
    expect(toggleAssignableRole(['responder'], 'shift_lead', true)).toEqual([
      'shift_lead',
      'responder',
    ])
  })

  it('checking מנהל also checks מנהל משמרות, אחמ״ש and כונן', () => {
    expect(toggleAssignableRole(['responder'], 'admin', true)).toEqual([
      'admin',
      'shift_manager',
      'shift_lead',
      'responder',
    ])
  })

  it('unchecking מנהל keeps the lower roles', () => {
    expect(
      toggleAssignableRole(['admin', 'shift_manager', 'shift_lead', 'responder'], 'admin', false),
    ).toEqual(['shift_manager', 'shift_lead', 'responder'])
  })

  it('unchecking אחמ״ש keeps כונן', () => {
    expect(toggleAssignableRole(['shift_lead', 'responder'], 'shift_lead', false)).toEqual([
      'responder',
    ])
  })
})

describe('shift_manager on the ladder', () => {
  it('ticking מנהל משמרות also ticks אחמ״ש and מתנדב', () => {
    expect(toggleAssignableRole(['responder'], 'shift_manager', true)).toEqual([
      'shift_manager',
      'shift_lead',
      'responder',
    ])
  })

  it('unticking מנהל משמרות leaves אחמ״ש and מתנדב', () => {
    expect(
      toggleAssignableRole(['shift_manager', 'shift_lead', 'responder'], 'shift_manager', false),
    ).toEqual(['shift_lead', 'responder'])
  })

  it('unticking מנהל keeps the roles below it', () => {
    expect(
      toggleAssignableRole(['admin', 'shift_manager', 'shift_lead', 'responder'], 'admin', false),
    ).toEqual(['shift_manager', 'shift_lead', 'responder'])
  })

  it('locks אחמ״ש and מתנדב while מנהל משמרות is ticked, but not מנהל משמרות itself', () => {
    const roles = ['shift_manager', 'shift_lead', 'responder'] as const
    expect(isAssignableRoleLocked(roles, 'shift_lead')).toBe(true)
    expect(isAssignableRoleLocked(roles, 'responder')).toBe(true)
    expect(isAssignableRoleLocked(roles, 'shift_manager')).toBe(false)
  })

  it('locks מנהל משמרות while מנהל is ticked', () => {
    expect(isAssignableRoleLocked(['admin', 'shift_manager', 'shift_lead', 'responder'], 'shift_manager')).toBe(
      true,
    )
  })

  it('implies the roles below מנהל משמרות', () => {
    expect(impliedAssignableRoles('shift_manager')).toEqual([
      'shift_manager',
      'shift_lead',
      'responder',
    ])
  })

  it('withImpliedAssignableRoles keeps מנהל משמרות instead of dropping it to אחמ״ש', () => {
    expect(withImpliedAssignableRoles(['shift_manager', 'shift_lead', 'responder'])).toEqual([
      'shift_manager',
      'shift_lead',
      'responder',
    ])
  })

  it('labels the highest role מנהל משמרות, above אחמ״ש and below מנהל', () => {
    expect(highestRoleLabel(['shift_manager', 'shift_lead', 'responder'])).toBe('מנהל משמרות')
    expect(highestRoleLabel(['admin', 'shift_manager', 'shift_lead', 'responder'])).toBe('מנהל')
    expect(highestRole(['shift_lead', 'shift_manager'])).toBe('shift_manager')
    expect(roleLabel('shift_manager')).toBe('מנהל משמרות')
  })

  it('shows an existing מנהל with the full ladder, so saving them adds the מנהל משמרות row', () => {
    expect(withImpliedAssignableRoles(['admin', 'shift_lead', 'responder'])).toEqual([
      'admin',
      'shift_manager',
      'shift_lead',
      'responder',
    ])
  })

  it('still ranks super_admin first', () => {
    expect(highestRole(['shift_manager', 'super_admin'])).toBe('super_admin')
  })
})
