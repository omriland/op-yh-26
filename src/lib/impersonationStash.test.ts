import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearImpersonationStash,
  dropLeftoverImpersonation,
  forgetImpersonationOnAuthEvent,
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

function doNotRememberLogin() {
  localStorage.setItem(
    REMEMBER_LOGIN_STORAGE_KEY,
    JSON.stringify({ remember: false, email: null, until: null }),
  )
}

function fullStorage() {
  return {
    ...memoryStorage(),
    setItem: () => {
      throw new Error('QuotaExceededError')
    },
  }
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
    doNotRememberLogin()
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

  it('falls back to this tab when the shared storage is full', () => {
    vi.stubGlobal('localStorage', fullStorage())
    expect(writeImpersonationStash(STASH)).toBe(true)
    expect(readImpersonationStash()).toEqual(STASH)
  })

  it('reports when it could not be saved anywhere', () => {
    vi.stubGlobal('localStorage', fullStorage())
    vi.stubGlobal('sessionStorage', fullStorage())
    expect(writeImpersonationStash(STASH)).toBe(false)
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

describe('forgetImpersonationOnAuthEvent', () => {
  it('forgets the own account on a real sign-out', () => {
    writeImpersonationStash(STASH)
    forgetImpersonationOnAuthEvent('SIGNED_OUT')
    expect(isImpersonating()).toBe(false)
  })

  it.each(['INITIAL_SESSION', 'SIGNED_IN', 'TOKEN_REFRESHED'])('keeps it on %s', (event) => {
    writeImpersonationStash(STASH)
    forgetImpersonationOnAuthEvent(event)
    expect(readImpersonationStash()).toEqual(STASH)
  })

  it('ignores a sign-out when each tab has its own sign-in', () => {
    doNotRememberLogin()
    writeImpersonationStash(STASH)
    forgetImpersonationOnAuthEvent('SIGNED_OUT')
    expect(readImpersonationStash()).toEqual(STASH)
  })
})

describe('dropLeftoverImpersonation', () => {
  it('keeps the stash while the viewed user is signed in', () => {
    writeImpersonationStash(STASH)
    dropLeftoverImpersonation('target')
    expect(readImpersonationStash()).toEqual(STASH)
  })

  it.each(['actor', 'someone-else'])('drops it when %s is signed in', (userId) => {
    writeImpersonationStash(STASH)
    dropLeftoverImpersonation(userId)
    expect(isImpersonating()).toBe(false)
  })
})
