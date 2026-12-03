import type { OtpStatus } from './phoneOtp'

export type LoginOtpCheck = 'idle' | 'ok' | 'check' | 'keep'

/**
 * Whether the login OTP gate should run again.
 *
 * A tab returning to the foreground makes Supabase emit SIGNED_IN for the
 * same user. Treating that as a new login sets the gate to "checking" and
 * unmounts the app, which closes whatever form was open.
 */
export function loginOtpCheck(input: {
  signedIn: boolean
  passwordSetup: boolean
  impersonating: boolean
  otpLoginEnabled: boolean
  userId: string | null
  clearedUserId: string | null
}): LoginOtpCheck {
  if (!input.signedIn || input.passwordSetup) return 'idle'
  if (input.impersonating || !input.otpLoginEnabled) return 'ok'
  if (input.userId && input.userId === input.clearedUserId) return 'keep'
  return 'check'
}

/**
 * What the login gate effect depends on. Supabase hands the app a new session
 * object on every token refresh and every tab focus. Depending on that object
 * restarted the gate while a person was waiting for a code: it unmounted, then
 * mounted again and texted a new code, which also invalidated the first one.
 */
export function loginOtpGateKey(input: {
  signedIn: boolean
  passwordSetup: boolean
  otpLoginEnabled: boolean
  userId: string | null
}): string {
  return [
    input.signedIn ? 'in' : 'out',
    input.passwordSetup ? 'setup' : 'ready',
    input.otpLoginEnabled ? 'otp' : 'no-otp',
    input.userId ?? '-',
  ].join('|')
}

export type OtpGateDecision =
  | { state: 'ok' }
  | { state: 'required'; maskedPhone: string | null; autoSend: boolean }

export const OTP_STATUS_RETRY_DELAYS_MS = [800, 2_000]

/**
 * Asks the server whether a code is needed.
 *
 * A failed check says nothing about the person. It used to open the gate and
 * text a code to someone whose device was already trusted. Retry first; if the
 * server still cannot answer, show the gate but let the person ask for the SMS.
 */
export async function resolveOtpGate(
  purpose: 'login_device' | 'users_page',
  fetchStatus: () => Promise<OtpStatus | { error: string }>,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  retryDelaysMs: number[] = OTP_STATUS_RETRY_DELAYS_MS,
  isCancelled: () => boolean = () => false,
): Promise<OtpGateDecision> {
  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
    let status: OtpStatus | { error: string }
    try {
      status = await fetchStatus()
    } catch {
      status = { error: 'status request failed' }
    }
    if (!('error' in status)) {
      const required = purpose === 'login_device' ? status.loginRequired : status.usersPageRequired
      return required
        ? { state: 'required', maskedPhone: status.maskedPhone, autoSend: true }
        : { state: 'ok' }
    }
    const delay = retryDelaysMs[attempt]
    if (delay === undefined || isCancelled()) break
    await sleep(delay)
    if (isCancelled()) break
  }
  return { state: 'required', maskedPhone: null, autoSend: false }
}
