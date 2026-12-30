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
