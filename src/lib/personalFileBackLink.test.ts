import { describe, expect, it } from 'vitest'
import { personalFileBackLink } from './personalFileBackLink'

describe('personalFileBackLink', () => {
  it('sends an admin back to the users page', () => {
    expect(personalFileBackLink(true)).toEqual({ label: 'חזרה למשתמשים', view: 'users' })
  })

  it('sends a non-admin back to the personal files list', () => {
    expect(personalFileBackLink(false)).toEqual({
      label: 'חזרה לתיקים אישיים',
      view: 'personal_files',
    })
  })

  it('returns to the list when an admin opened the file from the list', () => {
    expect(personalFileBackLink(true, 'personal_files').view).toBe('personal_files')
  })

  it('returns to users when opened from the users page', () => {
    expect(personalFileBackLink(false, 'users')).toEqual({ label: 'חזרה למשתמשים', view: 'users' })
  })

  it('uses the role rule when the origin is unknown', () => {
    expect(personalFileBackLink(true, undefined).view).toBe('users')
    expect(personalFileBackLink(false, undefined).view).toBe('personal_files')
  })
})
