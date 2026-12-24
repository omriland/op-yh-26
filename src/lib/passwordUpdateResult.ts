const SAME_AS_ADMIN_PASSWORD = 'זו הסיסמה שכבר מוגדרת לחשבון. בחרו סיסמה אחרת.'
const PASSWORD_TOO_WEAK =
  'הסיסמה אינה עומדת בדרישות. יש לכלול: 8 תווים לפחות, אות גדולה ותו מיוחד (למשל !).'
const SAVE_FAILED = 'שמירת הסיסמה נכשלה. נסו שוב.'

type PasswordSaveError = { code?: string; message: string } | null

export type PasswordUpdateResult = {
  error: string | null
  /** The typed password was in place before this save. */
  alreadySet: boolean
}

/**
 * The server refuses a password that is already set. That also happens when it
 * was just saved from another tab, or when the reply to the first save was lost.
 */
export function isPasswordAlreadySet(error: PasswordSaveError): boolean {
  return error?.code === 'same_password'
}

/**
 * What to tell the member after a password save. A password that is already set
 * works, so it is not an error, unless an admin chose it and the member still
 * has to replace it.
 */
export function describePasswordUpdate(
  error: PasswordSaveError,
  mustReplaceCurrent: boolean,
): PasswordUpdateResult {
  if (!error) return { error: null, alreadySet: false }
  if (isPasswordAlreadySet(error)) {
    return { error: mustReplaceCurrent ? SAME_AS_ADMIN_PASSWORD : null, alreadySet: true }
  }
  const tooWeak = /weak|least|characters|short/i.test(error.message)
  return { error: tooWeak ? PASSWORD_TOO_WEAK : SAVE_FAILED, alreadySet: false }
}
