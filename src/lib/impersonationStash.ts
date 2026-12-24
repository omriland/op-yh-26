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
function stashStorage(): StorageLike | null {
  return isRememberLoginEnabled() ? defaultRememberLoginStorage() : tabStorage()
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

export function writeImpersonationStash(stash: ImpersonationStash): void {
  removeStoredStash()
  stashStorage()?.setItem(STORAGE_KEY, JSON.stringify(stash))
  notifyImpersonationChange()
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
 * The stash holds the Super Admin's own sign-in. Once the viewed session is gone,
 * the next person to sign in on this browser must not be offered that account.
 */
export function dropImpersonationIfSessionEnded(signedInUserId: string | null): void {
  const stash = readImpersonationStash()
  if (!stash) return
  if (signedInUserId === stash.targetUserId || signedInUserId === stash.actorUserId) return
  clearImpersonationStash()
}
