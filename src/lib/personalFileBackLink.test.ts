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
})
