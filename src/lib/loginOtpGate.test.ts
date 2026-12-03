import { describe, expect, it, vi } from 'vitest'
import { loginOtpCheck, loginOtpGateKey, resolveOtpGate } from './loginOtpGate'
import type { OtpStatus } from './phoneOtp'

const base = {
  signedIn: true,
  passwordSetup: false,
  impersonating: false,
  otpLoginEnabled: true,
  userId: 'user-1',
  clearedUserId: null as string | null,
}

describe('loginOtpCheck', () => {
  it('checks OTP on a fresh sign-in', () => {
    expect(loginOtpCheck(base)).toBe('check')
  })

  it('does not restart the gate when the same user is signed in again', () => {
    // Tab focus makes Supabase emit SIGNED_IN with a new session object.
    // Restarting the gate unmounts the app and drops an open form.
    expect(loginOtpCheck({ ...base, clearedUserId: 'user-1' })).toBe('keep')
  })

  it('checks again for a different user', () => {
    expect(loginOtpCheck({ ...base, userId: 'user-2', clearedUserId: 'user-1' })).toBe('check')
  })

  it('idles when nobody is signed in or a password still has to be chosen', () => {
    expect(loginOtpCheck({ ...base, signedIn: false })).toBe('idle')
    expect(loginOtpCheck({ ...base, passwordSetup: true })).toBe('idle')
  })

  it('skips the gate when login OTP is off or the actor is impersonating', () => {
    expect(loginOtpCheck({ ...base, otpLoginEnabled: false })).toBe('ok')
    expect(loginOtpCheck({ ...base, impersonating: true })).toBe('ok')
  })
})

describe('loginOtpGateKey', () => {
  const keyInput = { signedIn: true, passwordSetup: false, otpLoginEnabled: true, userId: 'user-1' }

  it('stays the same across token refreshes and tab focus (same person, new session object)', () => {
    expect(loginOtpGateKey(keyInput)).toBe(loginOtpGateKey({ ...keyInput }))
  })

  it('changes for another person, a sign-out, or the flag being switched', () => {
    const key = loginOtpGateKey(keyInput)
    expect(loginOtpGateKey({ ...keyInput, userId: 'user-2' })).not.toBe(key)
    expect(loginOtpGateKey({ ...keyInput, signedIn: false, userId: null })).not.toBe(key)
    expect(loginOtpGateKey({ ...keyInput, otpLoginEnabled: false })).not.toBe(key)
    expect(loginOtpGateKey({ ...keyInput, passwordSetup: true })).not.toBe(key)
  })
})

describe('resolveOtpGate', () => {
  const noWait = async () => {}
  const status = (over: Partial<OtpStatus> = {}): OtpStatus => ({
    loginRequired: false,
    usersPageRequired: false,
    maskedPhone: '050-***-4567',
    ...over,
  })

  it('lets a trusted device straight in', async () => {
    const fetchStatus = vi.fn(async () => status())
    expect(await resolveOtpGate('login_device', fetchStatus, noWait)).toEqual({ state: 'ok' })
    expect(fetchStatus).toHaveBeenCalledTimes(1)
  })

  it('opens the gate and sends when the server says a code is needed', async () => {
    const gate = await resolveOtpGate('login_device', async () => status({ loginRequired: true }), noWait)
    expect(gate).toEqual({ state: 'required', maskedPhone: '050-***-4567', autoSend: true })
  })

  it('reads the users-page flag for the users page', async () => {
    const onlyLogin = status({ loginRequired: true })
    expect(await resolveOtpGate('users_page', async () => onlyLogin, noWait)).toEqual({ state: 'ok' })
    const gate = await resolveOtpGate('users_page', async () => status({ usersPageRequired: true }), noWait)
    expect(gate).toMatchObject({ state: 'required', autoSend: true })
  })

  it('retries a failed check and does not text a trusted device when the retry answers', async () => {
    const fetchStatus = vi
      .fn<() => Promise<OtpStatus | { error: string }>>()
      .mockResolvedValueOnce({ error: 'network' })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(status())
    expect(await resolveOtpGate('login_device', fetchStatus, noWait)).toEqual({ state: 'ok' })
    expect(fetchStatus).toHaveBeenCalledTimes(3)
  })

  it('waits between attempts with the given delays', async () => {
    const sleep = vi.fn(async (_ms: number) => {})
    await resolveOtpGate('login_device', async () => ({ error: 'x' }), sleep, [10, 20])
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([10, 20])
  })

  it('shows the gate without sending when the server never answers', async () => {
    const fetchStatus = vi.fn(async () => ({ error: 'x' }))
    const gate = await resolveOtpGate('login_device', fetchStatus, noWait)
    expect(gate).toEqual({ state: 'required', maskedPhone: null, autoSend: false })
    expect(fetchStatus).toHaveBeenCalledTimes(3)
  })

  it('stops retrying once the screen has moved on', async () => {
    const fetchStatus = vi.fn(async () => ({ error: 'x' }))
    await resolveOtpGate('login_device', fetchStatus, noWait, [1, 1], () => true)
    expect(fetchStatus).toHaveBeenCalledTimes(1)
  })
})
