import { beforeEach, describe, expect, it, vi } from 'vitest'
import { eventMayHaveEnrichments } from './eventEnrichments'

type Answer = { data: { id: string }[] | null; error: { message: string } | null }

const server = vi.hoisted(() => ({
  answer: { data: [], error: null } as Answer,
  askedFor: [] as unknown[],
}))

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => ({
      select: () => ({
        eq: (column: string, value: string) => ({
          limit: async () => {
            server.askedFor.push([table, column, value])
            return server.answer
          },
        }),
      }),
    }),
  },
}))

describe('eventMayHaveEnrichments (guards deleting an empty event)', () => {
  beforeEach(() => {
    server.askedFor.length = 0
  })

  it('is true when the event has an העשרה', async () => {
    server.answer = { data: [{ id: 'en-1' }], error: null }
    expect(await eventMayHaveEnrichments('ev-1')).toBe(true)
    expect(server.askedFor).toEqual([['event_enrichments', 'event_id', 'ev-1']])
  })

  it('is false when the server says there is none', async () => {
    server.answer = { data: [], error: null }
    expect(await eventMayHaveEnrichments('ev-1')).toBe(false)
  })

  it('is true when the server cannot answer, so nothing is deleted on a guess', async () => {
    server.answer = { data: null, error: { message: 'offline' } }
    expect(await eventMayHaveEnrichments('ev-1')).toBe(true)
  })
})
