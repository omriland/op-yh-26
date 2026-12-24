import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearImpersonationStash,
  dropImpersonationIfSessionEnded,
  isImpersonating,
  readImpersonationStash,
  subscribeImpersonationChange,
  writeImpersonationStash,
  type ImpersonationStash,
} from './impersonationStash'
import { REMEMBER_LOGIN_STORAGE_KEY } from './rememberLogin'

const STASH_KEY = 'yahpaz:impersonation'
const STASH: ImpersonationStash = {
  actorAccessToken: 'actor-access',
  actorRefreshToken: 'actor-refresh',
  actorUserId: 'actor',
  targetUserId: 'target',
  targetFullName: 'תמר אלון',
  targetCallsign: '902',
  startedAt: '2026-12-24T10:00:00.000Z',
}

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  }
}

/** A new tab, or the app reopened: same localStorage, empty sessionStorage. */
function openNewTab() {
  vi.stubGlobal('sessionStorage', memoryStorage())
}

function storageEvent(key: string | null): Event {
  return Object.assign(new Event('storage'), { key })
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('sessionStorage', memoryStorage())
  vi.stubGlobal('window', new EventTarget())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('impersonation stash storage', () => {
  it('is still there in a new tab, like the shared sign-in', () => {
    writeImpersonationStash(STASH)
    openNewTab()
    expect(readImpersonationStash()).toEqual(STASH)
  })

  it('stays in this tab only when the login is not remembered', () => {
    localStorage.setItem(
      REMEMBER_LOGIN_STORAGE_KEY,
      JSON.stringify({ remember: false, email: null, until: null }),
    )
    writeImpersonationStash(STASH)
    expect(readImpersonationStash()).toEqual(STASH)
    expect(localStorage.getItem(STASH_KEY)).toBeNull()
    openNewTab()
    expect(isImpersonating()).toBe(false)
  })

  it('still reads a stash an older version saved in this tab', () => {
    sessionStorage.setItem(STASH_KEY, JSON.stringify(STASH))
    expect(readImpersonationStash()).toEqual(STASH)
  })

  it('clears both places', () => {
    writeImpersonationStash(STASH)
    sessionStorage.setItem(STASH_KEY, JSON.stringify(STASH))
    clearImpersonationStash()
    expect(isImpersonating()).toBe(false)
  })
})

describe('subscribeImpersonationChange', () => {
  it('hears changes made in this tab and in another tab, until unsubscribed', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeImpersonationChange(listener)

    writeImpersonationStash(STASH)
    expect(listener).toHaveBeenCalledTimes(1)
    window.dispatchEvent(storageEvent(STASH_KEY))
    expect(listener).toHaveBeenCalledTimes(2)
    window.dispatchEvent(storageEvent('something-else'))
    expect(listener).toHaveBeenCalledTimes(2)
    // key null: the whole storage was cleared.
    window.dispatchEvent(storageEvent(null))
    expect(listener).toHaveBeenCalledTimes(3)

    unsubscribe()
    clearImpersonationStash()
    window.dispatchEvent(storageEvent(STASH_KEY))
    expect(listener).toHaveBeenCalledTimes(3)
  })
})

describe('dropImpersonationIfSessionEnded', () => {
  it('drops the saved own account once nobody is signed in', () => {
    writeImpersonationStash(STASH)
    dropImpersonationIfSessionEnded(null)
    expect(isImpersonating()).toBe(false)
  })

  it('drops it when a third account signs in', () => {
    writeImpersonationStash(STASH)
    dropImpersonationIfSessionEnded('someone-else')
    expect(isImpersonating()).toBe(false)
  })

  it('keeps it for the viewed user, and for the own account while switching', () => {
    writeImpersonationStash(STASH)
    dropImpersonationIfSessionEnded('target')
    dropImpersonationIfSessionEnded('actor')
    expect(readImpersonationStash()).toEqual(STASH)
  })
})
