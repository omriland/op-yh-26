import { afterEach, describe, expect, it, vi } from 'vitest'
import { rememberDocumentOpened, wasDocumentOpened } from './openedDocument'

function stubStorage() {
  const values = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  })
}

function blockStorage() {
  const refuse = () => {
    throw new Error('blocked')
  }
  vi.stubGlobal('sessionStorage', { getItem: refuse, setItem: refuse })
}

describe('opened document memory', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('remembers only the document that was opened', () => {
    stubStorage()

    rememberDocumentOpened('first')

    expect(wasDocumentOpened('first')).toBe(true)
    expect(wasDocumentOpened('second')).toBe(false)
  })

  it('counts a document as not opened, without failing, when storage is blocked', () => {
    blockStorage()

    expect(() => rememberDocumentOpened('first')).not.toThrow()
    expect(wasDocumentOpened('first')).toBe(false)
  })
})
