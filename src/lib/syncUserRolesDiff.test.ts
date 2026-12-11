import { describe, expect, it } from 'vitest'
import { syncUserRolesDiff } from './syncUserRolesDiff'

describe('syncUserRolesDiff', () => {
  it('does not remove super_admin when next roles omit it', () => {
    expect(
      syncUserRolesDiff(['admin', 'super_admin'], ['admin', 'responder']),
    ).toEqual({
      toAdd: ['responder'],
      toRemove: [],
    })
  })

  it('does not add super_admin even if present in next', () => {
    expect(syncUserRolesDiff(['admin'], ['admin', 'super_admin'])).toEqual({
      toAdd: [],
      toRemove: [],
    })
  })

  it('syncs normal role adds and removes', () => {
    expect(
      syncUserRolesDiff(['admin', 'responder'], ['shift_lead', 'responder']),
    ).toEqual({
      toAdd: ['shift_lead'],
      toRemove: ['admin'],
    })
  })

  it('inserts shift_manager like any other role', () => {
    expect(
      syncUserRolesDiff(['shift_lead', 'responder'], ['shift_manager', 'shift_lead', 'responder']),
    ).toEqual({ toAdd: ['shift_manager'], toRemove: [] })
  })

  it('deletes shift_manager like any other role', () => {
    expect(
      syncUserRolesDiff(['shift_manager', 'shift_lead', 'responder'], ['shift_lead', 'responder']),
    ).toEqual({ toAdd: [], toRemove: ['shift_manager'] })
  })

  it('keeps shift_manager when the edit does not touch it', () => {
    expect(
      syncUserRolesDiff(
        ['shift_manager', 'shift_lead', 'responder', 'super_admin'],
        ['shift_manager', 'shift_lead', 'responder'],
      ),
    ).toEqual({ toAdd: [], toRemove: [] })
  })
})
