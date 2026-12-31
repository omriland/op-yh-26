import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SIGNATURE_SAVE_FAILED, uploadSignature } from './documentSignature'

const supabaseCalls = vi.hoisted(() => ({
  upload: vi.fn(),
  remove: vi.fn(),
  insert: vi.fn(),
  findSignature: vi.fn(),
}))

vi.mock('../supabase', () => {
  const signatureQuery = {
    select: () => signatureQuery,
    eq: () => signatureQuery,
    maybeSingle: () => supabaseCalls.findSignature(),
    insert: (row: unknown) => supabaseCalls.insert(row),
  }
  return {
    supabase: {
      from: () => signatureQuery,
      storage: {
        from: () => ({ upload: supabaseCalls.upload, remove: supabaseCalls.remove }),
      },
    },
  }
})

const SIGNATURE_ID = '6f1c2a4e-9b7d-4c3a-8e21-0d5f7a9b1c2e'
const EARLIER_SIGNATURE_ID = 'b2d84c10-3a5e-4f96-a7c1-9e0f6b2d4a83'
const SIGNATURE_FILE = `${SIGNATURE_ID}.png`

function signDocument() {
  return uploadSignature({ documentId: 'document-1', userId: 'user-1', png: new Blob() })
}

function failInsertAndFind(savedId: string | null) {
  supabaseCalls.insert.mockResolvedValue({ error: { message: 'insert failed' } })
  supabaseCalls.findSignature.mockResolvedValue({
    data: savedId ? { id: savedId } : null,
    error: null,
  })
}

describe('uploadSignature', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(SIGNATURE_ID)
    supabaseCalls.upload.mockResolvedValue({ error: null })
    supabaseCalls.remove.mockResolvedValue({ error: null })
    supabaseCalls.insert.mockResolvedValue({ error: null })
  })

  it('saves the record under the id that names the file', async () => {
    expect(await signDocument()).toEqual({ ok: true, alreadySigned: false })
    expect(supabaseCalls.insert).toHaveBeenCalledWith(
      expect.objectContaining({ id: SIGNATURE_ID, signature_storage_path: SIGNATURE_FILE }),
    )
    expect(supabaseCalls.remove).not.toHaveBeenCalled()
  })

  it('writes no record when the upload fails', async () => {
    supabaseCalls.upload.mockResolvedValue({ error: { message: 'upload failed' } })

    expect(await signDocument()).toEqual({ ok: false, error: SIGNATURE_SAVE_FAILED })
    expect(supabaseCalls.insert).not.toHaveBeenCalled()
  })

  it('keeps the file when the failed insert was in fact committed', async () => {
    failInsertAndFind(SIGNATURE_ID)

    expect(await signDocument()).toEqual({ ok: true, alreadySigned: false })
    expect(supabaseCalls.remove).not.toHaveBeenCalled()
  })

  it('removes the new file and reports it when the document was already signed', async () => {
    failInsertAndFind(EARLIER_SIGNATURE_ID)

    expect(await signDocument()).toEqual({ ok: true, alreadySigned: true })
    expect(supabaseCalls.remove).toHaveBeenCalledWith([SIGNATURE_FILE])
  })

  it('removes the file and fails when no signature was saved', async () => {
    failInsertAndFind(null)

    expect(await signDocument()).toEqual({ ok: false, error: SIGNATURE_SAVE_FAILED })
    expect(supabaseCalls.remove).toHaveBeenCalledWith([SIGNATURE_FILE])
  })
})
