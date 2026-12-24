/** Session flag: invite/recovery URL was opened and password must be chosen. */
const STORAGE_KEY = 'yahpaz:password-setup'
/** Legacy one-time Auth OTP parked until the user clicks continue. */
const TOKEN_STASH_KEY = 'yahpaz:pending-otp'
/** Durable invite URL secret — reusable until registration completes. */
const INVITE_TOKEN_STASH_KEY = 'yahpaz:invite-token'

export type PasswordSetupReason = 'invite' | 'recovery' | 'admin_reset'

export type AuthTokenFromUrl = {
  token_hash: string
  type: 'invite' | 'recovery' | 'signup' | 'magiclink' | 'email'
}

/**
 * Must run before createClient() processes the auth redirect hash.
 * Invite links sign the user in immediately; we persist intent so the UI
 * can require a password instead of dropping them into the app.
 *
 * Important: `?set_password=1` alone must NOT re-arm the gate on refresh after
 * the auth hash was consumed — only treat it with a fresh auth payload.
 */
export function capturePasswordSetupIntentFromUrl(): void {
  if (typeof window === 'undefined') return
  capturePasswordSetupIntent(
    window.location.hash.replace(/^#/, ''),
    window.location.search,
  )
}

/** Access token the page was opened with, kept in memory for this page load only. */
let linkAccessToken: string | null = null

/**
 * True when this session is the one the emailed link just signed in. The stored
 * reason is not proof: a dead link sets it too, and leaves an older session.
 */
export function isSessionFromLink(session: { access_token: string }): boolean {
  return linkAccessToken !== null && session.access_token === linkAccessToken
}

/** Pure helper — used by capturePasswordSetupIntentFromUrl and unit tests. */
export function capturePasswordSetupIntent(hash: string, search: string): void {
  const hashParams = new URLSearchParams(hash.replace(/^#/, ''))
  const queryParams = new URLSearchParams(
    search.startsWith('?') ? search.slice(1) : search,
  )
  linkAccessToken = hashParams.get('access_token')
  const type = hashParams.get('type') ?? queryParams.get('type')
  const hasAuthPayload =
    hashParams.has('access_token') ||
    hashParams.has('refresh_token') ||
    hashParams.has('code') ||
    queryParams.has('code') ||
    queryParams.has('token_hash') ||
    queryParams.has('invite_token')

  if (type === 'recovery' && hasAuthPayload) {
    sessionStorage.setItem(STORAGE_KEY, 'recovery')
    return
  }

  if ((type === 'invite' || type === 'signup') && hasAuthPayload) {
    sessionStorage.setItem(STORAGE_KEY, 'invite')
    return
  }

  if (queryParams.get('set_password') === '1' && hasAuthPayload) {
    sessionStorage.setItem(STORAGE_KEY, 'invite')
  }
}

export function readAuthTokenFromUrl(): AuthTokenFromUrl | null {
  if (typeof window === 'undefined') return null
  return readAuthTokenFromSearch(window.location.search)
}

export function readAuthTokenFromSearch(search: string): AuthTokenFromUrl | null {
  const queryParams = new URLSearchParams(
    search.startsWith('?') ? search.slice(1) : search,
  )
  const token_hash = queryParams.get('token_hash')
  const type = queryParams.get('type')
  if (!token_hash || !type) return null
  if (
    type !== 'invite' &&
    type !== 'recovery' &&
    type !== 'signup' &&
    type !== 'magiclink' &&
    type !== 'email'
  ) {
    return null
  }
  return { token_hash, type }
}

export function readInviteTokenFromSearch(search: string): string | null {
  const queryParams = new URLSearchParams(
    search.startsWith('?') ? search.slice(1) : search,
  )
  const token = queryParams.get('invite_token')?.trim()
  return token || null
}

export function readInviteTokenFromUrl(): string | null {
  if (typeof window === 'undefined') return null
  return readInviteTokenFromSearch(window.location.search)
}

export function markPasswordSetupRequired(reason: PasswordSetupReason): void {
  sessionStorage.setItem(STORAGE_KEY, reason)
}

/**
 * The server may redeem an invite with a recovery-type token, and supabase-js
 * then reports PASSWORD_RECOVERY. That is still an invite: switching the
 * reason would remount the setup screen mid-redeem.
 */
export function reasonForRecoveryEvent(current: PasswordSetupReason | null): PasswordSetupReason {
  return current === 'invite' ? 'invite' : 'recovery'
}

/**
 * An invite link opened in a browser that is already signed in to a
 * registered account (an admin checking a copied link). The setup screen
 * would otherwise offer that account's own password, not the invitee's.
 * A pending account is the invitee itself, mid-registration: let it be.
 */
export function inviteLinkForOtherAccount(input: {
  reason: PasswordSetupReason | null
  signedIn: boolean
  invitePending: boolean | undefined
  hasInviteLink: boolean
}): boolean {
  return (
    input.reason === 'invite' &&
    input.signedIn &&
    input.invitePending === false &&
    input.hasInviteLink
  )
}

export function clearPasswordSetupIntent(): void {
  sessionStorage.removeItem(STORAGE_KEY)
  clearStashedAuthToken()
  clearStashedInviteToken()
}

export function stashAuthToken(token: AuthTokenFromUrl): void {
  sessionStorage.setItem(TOKEN_STASH_KEY, JSON.stringify(token))
}

export function readStashedAuthToken(): AuthTokenFromUrl | null {
  const raw = sessionStorage.getItem(TOKEN_STASH_KEY)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as AuthTokenFromUrl
    if (!parsed?.token_hash || !parsed?.type) return null
    return parsed
  } catch {
    return null
  }
}

export function clearStashedAuthToken(): void {
  sessionStorage.removeItem(TOKEN_STASH_KEY)
}

export function stashInviteToken(token: string): void {
  sessionStorage.setItem(INVITE_TOKEN_STASH_KEY, token)
  writeLocalInviteToken(token)
}

export function readStashedInviteToken(): string | null {
  return sessionStorage.getItem(INVITE_TOKEN_STASH_KEY) ?? readLocalInviteToken()
}

export function clearStashedInviteToken(): void {
  sessionStorage.removeItem(INVITE_TOKEN_STASH_KEY)
  writeLocalInviteToken(null)
}

/**
 * Durable invite_token stays in the URL until password is set. One-time
 * token_hash is stripped after stash so email scanners cannot replay it.
 */
export function stripPasswordSetupFromUrl(): void {
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  const before = url.href
  url.searchParams.delete('token_hash')
  if (!url.searchParams.has('invite_token')) {
    url.searchParams.delete('set_password')
    url.searchParams.delete('type')
    url.searchParams.delete('invite_token')
  }
  if (url.href === before) return
  const next = `${url.pathname}${url.search}${url.hash}`
  window.history.replaceState(window.history.state, '', next || '/')
}

/** Drop the whole invite (durable token included) when leaving the link unused. */
export function stripInviteLinkFromUrl(): void {
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  const before = url.href
  for (const key of ['token_hash', 'set_password', 'type', 'invite_token']) {
    url.searchParams.delete(key)
  }
  if (url.href === before) return
  const next = `${url.pathname}${url.search}${url.hash}`
  window.history.replaceState(window.history.state, '', next || '/')
}

/** URL first (survives in-app browser hops), then session/local stash. */
export function resolveInviteToken(search?: string): string | null {
  const fromUrl =
    search !== undefined
      ? readInviteTokenFromSearch(search)
      : readInviteTokenFromUrl()
  if (fromUrl) {
    stashInviteToken(fromUrl)
    return fromUrl
  }
  return readStashedInviteToken()
}

function readLocalInviteToken(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage.getItem(INVITE_TOKEN_STASH_KEY)
  } catch {
    return null
  }
}

function writeLocalInviteToken(token: string | null): void {
  try {
    if (typeof localStorage === 'undefined') return
    if (token) localStorage.setItem(INVITE_TOKEN_STASH_KEY, token)
    else localStorage.removeItem(INVITE_TOKEN_STASH_KEY)
  } catch {
    /* private mode / blocked storage */
  }
}

export function getPasswordSetupReason(): PasswordSetupReason | null {
  const value = sessionStorage.getItem(STORAGE_KEY)
  if (value === 'invite' || value === 'recovery' || value === 'admin_reset') return value
  return null
}
