import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SIGNATURE_SAVE_FAILED, saveTypedSignature } from './documentSignature'

const supabaseCalls = vi.hoisted(() => ({
  upload: vi.fn(),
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
      storage: { from: () => ({ upload: supabaseCalls.upload }) },
    },
  }
})

function signMessage(typedName: string) {
  return saveTypedSignature({ documentId: 'document-1', userId: 'user-1', typedName })
}

function failInsertAndFind(savedId: string | null) {
  supabaseCalls.insert.mockResolvedValue({ error: { message: 'insert failed' } })
  supabaseCalls.findSignature.mockResolvedValue({
    data: savedId ? { id: savedId } : null,
    error: null,
  })
}

describe('saveTypedSignature', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    supabaseCalls.insert.mockResolvedValue({ error: null })
  })

  it('saves a typed signature built from the entered name, with no image', async () => {
    expect(await signMessage('  ישראל ישראלי ')).toEqual({ ok: true, alreadySigned: false })

    expect(supabaseCalls.insert).toHaveBeenCalledTimes(1)
    const savedRow = supabaseCalls.insert.mock.calls[0][0]
    expect(savedRow).toMatchObject({
      document_id: 'document-1',
      user_id: 'user-1',
      signature_kind: 'typed',
      signature_text: 'ישראל ישראלי',
    })
    expect(savedRow.signature_storage_path ?? null).toBeNull()
    expect(supabaseCalls.upload).not.toHaveBeenCalled()
  })

  it.each(['', '   ', '\u200B\u200C\u2060'])(
    'rejects a name with nothing visible (%j) and writes no signature row',
    async (blankName) => {
      expect(await signMessage(blankName)).toMatchObject({ ok: false })
      expect(supabaseCalls.insert).not.toHaveBeenCalled()
    },
  )

  it('fails when the row was not saved, so the message still counts as unsigned', async () => {
    failInsertAndFind(null)

    expect(await signMessage('ישראל ישראלי')).toEqual({ ok: false, error: SIGNATURE_SAVE_FAILED })
  })

  it('succeeds when a signature for this message already stands', async () => {
    failInsertAndFind('earlier-signature')

    expect(await signMessage('ישראל ישראלי')).toMatchObject({ ok: true })
  })
})
