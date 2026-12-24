import type { PasswordSetupReason } from './passwordSetup'

const SAME_PASSWORD_AS_ADMIN_CHOSE =
  'זו הסיסמה שכבר מוגדרת לחשבון. בחרו סיסמה אחרת.'
const PASSWORD_TOO_WEAK =
  'הסיסמה אינה עומדת בדרישות. יש לכלול: 8 תווים לפחות, אות גדולה ותו מיוחד (למשל !).'
const SAVE_FAILED = 'שמירת הסיסמה נכשלה. נסו שוב.'

/**
 * What to tell the member after a password save was refused, or null when the
 * password they typed is in place.
 *
 * The server refuses a password that is already set. That happens when it was
 * just saved from another tab, or when the reply to the first save was lost, so
 * for a reset or an invite it is a success. After an admin chose the password,
 * the member must pick a different one.
 */
export function passwordUpdateError(
  error: { code?: string; message: string } | null,
  reason: PasswordSetupReason | null,
): string | null {
  if (!error) return null
  if (error.code === 'same_password') {
    return reason === 'admin_reset' ? SAME_PASSWORD_AS_ADMIN_CHOSE : null
  }
  if (/weak|least|characters|short/i.test(error.message)) return PASSWORD_TOO_WEAK
  return SAVE_FAILED
}
