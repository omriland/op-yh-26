import { describe, expect, it } from 'vitest'
import { hasScrolledToEnd, revealedSignatureInput } from './signingSteps'

// A 300px box holding a message 1000px long: the end is reached at scrollTop 700.
const LONG_MESSAGE = { clientHeight: 300, scrollHeight: 1000 }

describe('hasScrolledToEnd', () => {
  it('is false when a long message has just been opened', () => {
    expect(hasScrolledToEnd({ ...LONG_MESSAGE, scrollTop: 0 })).toBe(false)
  })

  it('is false while lines are still below the box', () => {
    expect(hasScrolledToEnd({ ...LONG_MESSAGE, scrollTop: 600 })).toBe(false)
  })

  it('is true at the bottom of a long message', () => {
    expect(hasScrolledToEnd({ ...LONG_MESSAGE, scrollTop: 700 })).toBe(true)
  })

  it('is true when a zoomed screen stops a fraction of a pixel short of the bottom', () => {
    expect(hasScrolledToEnd({ ...LONG_MESSAGE, scrollTop: 699.5 })).toBe(true)
  })

  it('is true without scrolling when the whole message fits in the box', () => {
    expect(hasScrolledToEnd({ scrollTop: 0, clientHeight: 300, scrollHeight: 120 })).toBe(true)
  })
})

describe('revealedSignatureInput for a PDF document', () => {
  const document = { kind: 'document', hasScrolledToMessageEnd: false } as const

  it('offers nothing to sign with before the PDF is opened', () => {
    expect(revealedSignatureInput({ ...document, hasOpenedDocument: false })).toBeNull()
  })

  it('offers only the drawn signature once the PDF is opened', () => {
    expect(revealedSignatureInput({ ...document, hasOpenedDocument: true })).toBe('drawn')
  })

  it('is not unlocked by scrolling instead of opening the PDF', () => {
    const scrolledOnly = { ...document, hasOpenedDocument: false, hasScrolledToMessageEnd: true }

    expect(revealedSignatureInput(scrolledOnly)).toBeNull()
  })
})

describe('revealedSignatureInput for a typed message', () => {
  const message = { kind: 'message', hasOpenedDocument: false } as const

  it('offers nothing to sign with before the end of the message is reached', () => {
    expect(revealedSignatureInput({ ...message, hasScrolledToMessageEnd: false })).toBeNull()
  })

  it('offers the typed name once the end of the message is reached', () => {
    expect(revealedSignatureInput({ ...message, hasScrolledToMessageEnd: true })).toBe('typed')
  })
})
