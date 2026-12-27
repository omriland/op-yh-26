import { describe, expect, it } from 'vitest'
import { shiftMenuActions, showsNewShiftEventButton } from './shiftActionsMenu'
import { SHIFT_REOPEN_BUTTON, SHIFT_REOPEN_CLOSE_BUTTON } from './shiftReopen'

const NOTHING_ALLOWED = {
  canEdit: false,
  canCreateEvent: false,
  canReopen: false,
  canEndReopen: false,
  deleteAccess: { kind: 'hidden' },
} as const

describe('shiftMenuActions', () => {
  it('is empty when the viewer may do nothing, so no menu is drawn', () => {
    expect(shiftMenuActions(NOTHING_ALLOWED)).toEqual([])
  })

  it('lists every allowed action in order, with delete last', () => {
    const actions = shiftMenuActions({
      canEdit: true,
      canCreateEvent: true,
      canReopen: true,
      canEndReopen: true,
      deleteAccess: { kind: 'allowed' },
    })
    expect(actions.map((action) => action.label)).toEqual([
      'עריכת המשמרת',
      'אירוע חדש',
      SHIFT_REOPEN_BUTTON,
      SHIFT_REOPEN_CLOSE_BUTTON,
      'מחיקת המשמרת',
    ])
    expect(actions.filter((action) => action.danger).map((action) => action.id)).toEqual(['delete'])
  })

  it.each([
    ['canEdit', 'edit'],
    ['canCreateEvent', 'new_event'],
    ['canReopen', 'reopen'],
    ['canEndReopen', 'end_reopen'],
  ] as const)('%s alone gives only its own action', (permission, id) => {
    const actions = shiftMenuActions({ ...NOTHING_ALLOWED, [permission]: true })
    expect(actions.map((action) => action.id)).toEqual([id])
  })

  it('an allowed delete can be pressed and explains nothing', () => {
    const [action] = shiftMenuActions({ ...NOTHING_ALLOWED, deleteAccess: { kind: 'allowed' } })
    expect(action.id).toBe('delete')
    expect(action.disabled).toBe(false)
    expect(action.hint).toBeUndefined()
  })

  it('keeps a blocked delete in the menu, disabled, with its reason', () => {
    const [action] = shiftMenuActions({
      ...NOTHING_ALLOWED,
      deleteAccess: { kind: 'blocked', reason: 'כבר נרשמו נתונים' },
    })
    expect(action).toMatchObject({ id: 'delete', disabled: true, hint: 'כבר נרשמו נתונים' })
  })
})

describe('showsNewShiftEventButton', () => {
  it('a manager of a closed shift gets it in the menu, not as a button', () => {
    expect(showsNewShiftEventButton({ canCreateEvent: true, phase: 'closed', manages: true })).toBe(false)
  })

  it.each(['planned', 'active', 'finishing'] as const)(
    'stays a button for a manager while the shift is %s',
    (phase) => {
      expect(showsNewShiftEventButton({ canCreateEvent: true, phase, manages: true })).toBe(true)
    },
  )

  it('stays a button for the crew after the shift closed', () => {
    expect(showsNewShiftEventButton({ canCreateEvent: true, phase: 'closed', manages: false })).toBe(true)
  })

  it.each([true, false])('never shows without the right to create (manages: %s)', (manages) => {
    expect(showsNewShiftEventButton({ canCreateEvent: false, phase: 'active', manages })).toBe(false)
    expect(showsNewShiftEventButton({ canCreateEvent: false, phase: 'closed', manages })).toBe(false)
  })
})
