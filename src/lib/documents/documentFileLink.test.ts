import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocumentFileLink, isDocumentFileLinkStale } from './documentSignature'

const createSignedUrl = vi.hoisted(() => vi.fn())
const from = vi.hoisted(() => vi.fn(() => ({ createSignedUrl })))

vi.mock('../supabase', () => ({ supabase: { storage: { from } } }))

const PATH = 'dd000000-0000-4000-8000-000000000001.pdf'
const MINUTE = 60 * 1000

describe('createDocumentFileLink', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it('returns a one-hour link to the file in the documents bucket', async () => {
    createSignedUrl.mockResolvedValue({ data: { signedUrl: 'https://link' }, error: null })

    expect(await createDocumentFileLink(PATH)).toBe('https://link')
    expect(from).toHaveBeenCalledWith('documents')
    expect(createSignedUrl).toHaveBeenCalledWith(PATH, 3600)
  })

  it('returns null when the link cannot be made', async () => {
    createSignedUrl.mockResolvedValue({ data: null, error: { message: 'not found' } })

    expect(await createDocumentFileLink(PATH)).toBeNull()
  })
})

describe('isDocumentFileLinkStale', () => {
  it('keeps a fresh link', () => {
    expect(isDocumentFileLinkStale(0, 10 * MINUTE)).toBe(false)
  })

  it('replaces a link that is about to end', () => {
    expect(isDocumentFileLinkStale(0, 56 * MINUTE)).toBe(true)
  })
})
