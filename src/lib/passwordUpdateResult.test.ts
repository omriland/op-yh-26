import { describe, expect, it } from 'vitest'
import { describePasswordUpdate } from './passwordUpdateResult'

const samePassword = {
  code: 'same_password',
  message: 'New password should be different from the old password.',
}

describe('describePasswordUpdate', () => {
  it('reports a new password that went through', () => {
    expect(describePasswordUpdate(null, false)).toEqual({ error: null, alreadySet: false })
  })

  it('does not call a password that is already set an error', () => {
    expect(describePasswordUpdate(samePassword, false)).toEqual({ error: null, alreadySet: true })
  })

  it('refuses to keep the password an admin chose', () => {
    expect(describePasswordUpdate(samePassword, true).error).toBe(
      'זו הסיסמה שכבר מוגדרת לחשבון. בחרו סיסמה אחרת.',
    )
  })

  it('names the password rules when the server finds it weak', () => {
    const weak = { code: 'weak_password', message: 'Password should be at least 8 characters.' }
    expect(describePasswordUpdate(weak, false).error).toContain('הסיסמה אינה עומדת בדרישות')
  })

  it('still reports a save that really failed', () => {
    const noSession = { message: 'Auth session missing!' }
    expect(describePasswordUpdate(noSession, false)).toEqual({
      error: 'שמירת הסיסמה נכשלה. נסו שוב.',
      alreadySet: false,
    })
  })
})
