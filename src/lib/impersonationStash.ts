import { defaultRememberLoginStorage, isRememberLoginEnabled, type StorageLike } from './rememberLogin'

const STORAGE_KEY = 'yahpaz:impersonation'
const IMPERSONATION_CHANGE_EVENT = 'yahpaz:impersonation'

export type ImpersonationStash = {
  actorAccessToken: string
  actorRefreshToken: string
  actorUserId: string
  targetUserId: string
  targetFullName: string
  targetCallsign: string
  startedAt: string
}

function notifyImpersonationChange() {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new Event(IMPERSONATION_CHANGE_EVENT))
}

function tabStorage(): StorageLike | null {
  return typeof sessionStorage === 'undefined' ? null : sessionStorage
}

/**
 * The stash lives where the sign-in lives (see authStorage.ts). A remembered
 * sign-in is shared by every tab and survives a restart, so the way back must too.
 */
function preferredStorage(): StorageLike | null {
  return isRememberLoginEnabled() ? defaultRememberLoginStorage() : tabStorage()
}

/** False when the browser has no such storage, or it is full or blocked. */
function trySave(storage: StorageLike | null, value: string): boolean {
  if (!storage) return false
  try {
    storage.setItem(STORAGE_KEY, value)
    return true
  } catch {
    return false
  }
}

export function readImpersonationStash(): ImpersonationStash | null {
  const raw =
    defaultRememberLoginStorage()?.getItem(STORAGE_KEY) ?? tabStorage()?.getItem(STORAGE_KEY)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as ImpersonationStash
    if (
      !parsed?.actorAccessToken ||
      !parsed?.actorRefreshToken ||
      !parsed?.actorUserId ||
      !parsed?.targetUserId
    ) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

function removeStoredStash(): void {
  defaultRememberLoginStorage()?.removeItem(STORAGE_KEY)
  tabStorage()?.removeItem(STORAGE_KEY)
}

/** Returns false when it could not be saved, so there would be no way back. */
export function writeImpersonationStash(stash: ImpersonationStash): boolean {
  removeStoredStash()
  const value = JSON.stringify(stash)
  const saved = trySave(preferredStorage(), value) || trySave(tabStorage(), value)
  notifyImpersonationChange()
  return saved
}

export function clearImpersonationStash(): void {
  removeStoredStash()
  notifyImpersonationChange()
}

export function isImpersonating(): boolean {
  return readImpersonationStash() !== null
}

/** Calls `listener` when viewing-as starts or stops, in this tab or in another one. */
export function subscribeImpersonationChange(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) listener()
  }
  window.addEventListener(IMPERSONATION_CHANGE_EVENT, listener)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(IMPERSONATION_CHANGE_EVENT, listener)
    window.removeEventListener('storage', onStorage)
  }
}

/**
 * The stash holds the Super Admin's own sign-in, so it must not outlive the viewed
 * session. Only a real sign-out counts: a session that is missing because the
 * connection dropped comes back. A tab-only sign-in hears other tabs' sign-outs
 * too, and its stash ends with the tab.
 */
export function forgetImpersonationOnAuthEvent(event: string): void {
  if (event === 'SIGNED_OUT' && isRememberLoginEnabled()) clearImpersonationStash()
}

/**
 * On load, a stash counts only while the viewed user is the one signed in. Anything
 * else is a leftover: a switch that was cut off, or someone else's emailed sign-in
 * link, and that person must not be offered the Super Admin's account.
 */
export function dropLeftoverImpersonation(signedInUserId: string): void {
  const stash = readImpersonationStash()
  if (stash && stash.targetUserId !== signedInUserId) clearImpersonationStash()
}
