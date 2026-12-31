import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadMyDocuments } from './myDocuments'

const from = vi.hoisted(() => vi.fn())

vi.mock('../supabase', () => ({ supabase: { from } }))

const MEMBER = 'member'

/** A query that can be chained in any order and resolves to the table's rows. */
function queryOf(rows: unknown[]) {
  const query = {
    select: () => query,
    eq: () => query,
    order: () => query,
    then: (resolve: (answer: unknown) => unknown) => resolve({ data: rows, error: null }),
  }
  return query
}

function answerTables(tables: Record<string, unknown[]>) {
  from.mockImplementation((table: string) => queryOf(tables[table]))
}

describe('loadMyDocuments', () => {
  beforeEach(() => vi.resetAllMocks())

  it('leaves out an item addressed to others', async () => {
    answerTables({
      documents: [
        { id: 'all', audience_kind: 'everyone' },
        { id: 'mine', audience_kind: 'chosen' },
        { id: 'others', audience_kind: 'chosen' },
      ],
      document_audience: [{ document_id: 'mine' }],
      document_signatures: [],
    })

    const documents = await loadMyDocuments(MEMBER)

    expect(documents.map((document) => document.id)).toEqual(['all', 'mine'])
  })

  it('gives each item the member’s own signature, and empty fields when unsigned', async () => {
    const drawn = {
      signed_at: '2026-12-20T10:00:00Z',
      signature_kind: 'drawn',
      signature_text: null,
      signature_storage_path: 'abc.png',
    }
    const typed = {
      signed_at: '2026-12-21T10:00:00Z',
      signature_kind: 'typed',
      signature_text: 'ישראל ישראלי',
      signature_storage_path: null,
    }
    answerTables({
      documents: ['pdf', 'message', 'open'].map((id) => ({ id, audience_kind: 'everyone' })),
      document_audience: [],
      document_signatures: [
        { document_id: 'pdf', ...drawn },
        { document_id: 'message', ...typed },
      ],
    })

    const documents = await loadMyDocuments(MEMBER)

    expect(documents).toEqual([
      {
        id: 'open',
        audience_kind: 'everyone',
        signed_at: null,
        signature_kind: null,
        signature_text: null,
        signature_storage_path: null,
      },
      { id: 'pdf', audience_kind: 'everyone', ...drawn },
      { id: 'message', audience_kind: 'everyone', ...typed },
    ])
  })

  it('lists unsigned items first and keeps the published order within each group', async () => {
    answerTables({
      documents: ['signed-new', 'open-new', 'signed-old', 'open-old'].map((id) => ({
        id,
        audience_kind: 'everyone',
      })),
      document_audience: [],
      document_signatures: [
        { document_id: 'signed-new', signed_at: '2026-12-20T10:00:00Z' },
        { document_id: 'signed-old', signed_at: '2026-12-10T10:00:00Z' },
      ],
    })

    const documents = await loadMyDocuments(MEMBER)

    expect(documents.map((document) => document.id)).toEqual([
      'open-new',
      'open-old',
      'signed-new',
      'signed-old',
    ])
  })
})
