import { describe, expect, it } from 'vitest'
import {
  addRecentSearch,
  clearRecentSearches,
  readRecentSearches,
  recentSearchesKey,
} from './recentSearches'

function memoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => void map.delete(k),
    setItem: (k, v) => void map.set(k, v),
  }
}

const throwing = {
  getItem: () => {
    throw new Error('blocked')
  },
  setItem: () => {
    throw new Error('blocked')
  },
  removeItem: () => {
    throw new Error('blocked')
  },
} as unknown as Storage

describe('recent searches', () => {
  it('keeps the newest five, newest first, without repeats', () => {
    const store = memoryStorage()
    for (const q of ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ב']) addRecentSearch(q, 'dana', store)
    expect(readRecentSearches('dana', store)).toEqual(['ב', 'ו', 'ה', 'ד', 'ג'])
  })
  it('ignores blank queries and trims', () => {
    const store = memoryStorage()
    addRecentSearch('   ', 'dana', store)
    addRecentSearch('  כביש 6 ', 'dana', store)
    expect(readRecentSearches('dana', store)).toEqual(['כביש 6'])
  })
  it('never shows one person the searches of another on a shared computer', () => {
    const store = memoryStorage()
    addRecentSearch('050-1234567', 'admin', store)
    expect(readRecentSearches('responder', store)).toEqual([])
    clearRecentSearches('responder', store)
    expect(readRecentSearches('admin', store)).toEqual(['050-1234567'])
  })
  it('clears', () => {
    const store = memoryStorage()
    addRecentSearch('x', 'dana', store)
    clearRecentSearches('dana', store)
    expect(readRecentSearches('dana', store)).toEqual([])
  })
  it('survives blocked storage and corrupt data', () => {
    expect(readRecentSearches('dana', throwing)).toEqual([])
    expect(addRecentSearch('x', 'dana', throwing)).toEqual(['x'])
    expect(() => clearRecentSearches('dana', throwing)).not.toThrow()
    const store = memoryStorage()
    store.setItem(recentSearchesKey('dana'), '{nope')
    expect(readRecentSearches('dana', store)).toEqual([])
    store.setItem(recentSearchesKey('dana'), JSON.stringify(['ok', 3, null]))
    expect(readRecentSearches('dana', store)).toEqual(['ok'])
  })
  it('works without storage at all', () => {
    expect(readRecentSearches('dana', null)).toEqual([])
  })
})
