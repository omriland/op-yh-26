import { describe, expect, it } from 'vitest'
import {
  COCKPIT_MINE_ONLY_STORAGE_KEY,
  isMyCockpitEvent,
  readCockpitMineOnly,
  selectionWithinVisible,
  visibleCockpitReel,
  writeCockpitMineOnly,
} from './cockpitMineFilter'

type TestEvent = {
  id: string
  shift_lead_id: string | null
  secondary_leads?: { user_id: string }[]
}

function event(id: string, mainLead: string | null, secondaryIds?: string[]): TestEvent {
  return {
    id,
    shift_lead_id: mainLead,
    ...(secondaryIds ? { secondary_leads: secondaryIds.map((user_id) => ({ user_id })) } : {}),
  }
}

function memoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear() {
      map.clear()
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null
    },
    key(index: number) {
      return [...map.keys()][index] ?? null
    },
    removeItem(key: string) {
      map.delete(key)
    },
    setItem(key: string, value: string) {
      map.set(key, value)
    },
  }
}

describe('isMyCockpitEvent', () => {
  it('is true when the viewer is the main lead', () => {
    expect(isMyCockpitEvent(event('a', 'me', []), 'me')).toBe(true)
  })

  it('is true when the viewer is a secondary lead', () => {
    expect(isMyCockpitEvent(event('a', 'other', ['x', 'me']), 'me')).toBe(true)
  })

  it('is false when the viewer is neither main nor secondary', () => {
    expect(isMyCockpitEvent(event('a', 'other', ['x']), 'me')).toBe(false)
  })

  it('is false without a viewer', () => {
    expect(isMyCockpitEvent(event('a', 'other', ['x']), undefined)).toBe(false)
    expect(isMyCockpitEvent(event('a', null, []), '')).toBe(false)
    expect(isMyCockpitEvent(event('a', null), undefined)).toBe(false)
    expect(isMyCockpitEvent(event('a', null, ['x']), undefined)).toBe(false)
  })

  it('is false when secondary leads are missing and the main lead is someone else', () => {
    expect(isMyCockpitEvent(event('a', 'other'), 'me')).toBe(false)
  })
})

describe('visibleCockpitReel', () => {
  const reel = [
    event('mine-main', 'me', []),
    event('other-1', 'other', ['x']),
    event('mine-secondary', 'other', ['me']),
    event('other-2', 'other', []),
  ]

  it('returns every row in the same order when the toggle is off', () => {
    expect(visibleCockpitReel(reel, 'me', false).map((e) => e.id)).toEqual([
      'mine-main',
      'other-1',
      'mine-secondary',
      'other-2',
    ])
  })

  it('keeps only the viewer rows, in order, when the toggle is on', () => {
    expect(visibleCockpitReel(reel, 'me', true).map((e) => e.id)).toEqual([
      'mine-main',
      'mine-secondary',
    ])
  })

  it('returns nothing when the toggle is on and there is no viewer', () => {
    expect(visibleCockpitReel(reel, undefined, true)).toEqual([])
  })
})

describe('cockpit mine-only storage', () => {
  it('reads false from empty storage', () => {
    expect(readCockpitMineOnly(memoryStorage())).toBe(false)
  })

  it('remembers on as "1" under the storage key', () => {
    const storage = memoryStorage()
    writeCockpitMineOnly(true, storage)
    expect(storage.getItem(COCKPIT_MINE_ONLY_STORAGE_KEY)).toBe('1')
    expect(readCockpitMineOnly(storage)).toBe(true)
  })

  it('removes the key when turned off', () => {
    const storage = memoryStorage()
    writeCockpitMineOnly(true, storage)
    writeCockpitMineOnly(false, storage)
    expect(storage.getItem(COCKPIT_MINE_ONLY_STORAGE_KEY)).toBeNull()
    expect(readCockpitMineOnly(storage)).toBe(false)
  })

  it('reads false without storage', () => {
    expect(readCockpitMineOnly(null)).toBe(false)
  })

  it('reads false when reading throws', () => {
    const blocked = {
      getItem() {
        throw new Error('blocked')
      },
    } as unknown as Storage
    expect(readCockpitMineOnly(blocked)).toBe(false)
  })

  it('does not throw when writing is blocked', () => {
    const blocked = {
      setItem() {
        throw new Error('blocked')
      },
      removeItem() {
        throw new Error('blocked')
      },
    } as unknown as Storage
    expect(() => writeCockpitMineOnly(true, blocked)).not.toThrow()
    expect(() => writeCockpitMineOnly(false, blocked)).not.toThrow()
  })
})

describe('selectionWithinVisible', () => {
  it('keeps the selection when it is visible', () => {
    expect(selectionWithinVisible(['a', 'b'], 'b')).toBe('b')
  })

  it('falls back to the first event when the selection is hidden', () => {
    expect(selectionWithinVisible(['a', 'b'], 'z')).toBe('a')
    expect(selectionWithinVisible(['a', 'b'], undefined)).toBe('a')
  })

  it('returns nothing for an empty list', () => {
    expect(selectionWithinVisible([], 'a')).toBeUndefined()
  })
})

describe('cockpit mine-only storage per user', () => {
  it('keeps each user setting apart from the shared key', () => {
    const storage = memoryStorage()
    writeCockpitMineOnly(true, storage, 'u1')
    expect(storage.getItem(`${COCKPIT_MINE_ONLY_STORAGE_KEY}:u1`)).toBe('1')
    expect(readCockpitMineOnly(storage, 'u1')).toBe(true)
    expect(readCockpitMineOnly(storage, 'u2')).toBe(false)
    expect(readCockpitMineOnly(storage)).toBe(false)
  })

  it('removes only that user key when turned off', () => {
    const storage = memoryStorage()
    writeCockpitMineOnly(true, storage, 'u1')
    writeCockpitMineOnly(true, storage, 'u2')
    writeCockpitMineOnly(false, storage, 'u1')
    expect(readCockpitMineOnly(storage, 'u1')).toBe(false)
    expect(readCockpitMineOnly(storage, 'u2')).toBe(true)
  })
})
