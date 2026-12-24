import { describe, expect, it } from 'vitest'
import { passwordUpdateError } from './passwordUpdateResult'

const samePassword = {
  code: 'same_password',
  message: 'New password should be different from the old password.',
}

describe('passwordUpdateError', () => {
  it('reports no error when the save went through', () => {
    expect(passwordUpdateError(null, 'recovery')).toBeNull()
  })

  it.each(['recovery', 'invite'] as const)(
    'counts an already saved password as saved (%s)',
    (reason) => {
      expect(passwordUpdateError(samePassword, reason)).toBeNull()
    },
  )

  it('asks for a different password when an admin chose the current one', () => {
    expect(passwordUpdateError(samePassword, 'admin_reset')).toBe(
      'זו הסיסמה שכבר מוגדרת לחשבון. בחרו סיסמה אחרת.',
    )
  })

  it('names the password rules when the server finds it weak', () => {
    const weak = { code: 'weak_password', message: 'Password should be at least 8 characters.' }
    expect(passwordUpdateError(weak, 'recovery')).toContain('הסיסמה אינה עומדת בדרישות')
  })

  it('still reports a save that really failed', () => {
    const noSession = { message: 'Auth session missing!' }
    expect(passwordUpdateError(noSession, 'recovery')).toBe('שמירת הסיסמה נכשלה. נסו שוב.')
  })
})
