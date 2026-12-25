import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchEventIdsWithMedia } from './eventMedia'

type Row = { event_id: string }
type Answer = { data: Row[] | null; error: { message: string } | null }

const calls = vi.hoisted(() => [] as { table: string; columns: string; filterColumn: string; eventIds: string[] }[])
const answers = vi.hoisted(() => ({}) as Record<string, (eventIds: string[]) => Answer>)

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => ({
      select: (columns: string) => ({
        in: async (filterColumn: string, eventIds: string[]) => {
          calls.push({ table, columns, filterColumn, eventIds })
          return answers[table]!(eventIds)
        },
      }),
    }),
  },
}))

/** Answers with the asked ids that are in `withPhotos`, as the database would. */
function rowsFor(...withPhotos: string[]) {
  return (eventIds: string[]): Answer => ({
    data: eventIds.filter((id) => withPhotos.includes(id)).map((event_id) => ({ event_id })),
    error: null,
  })
}

const failed = (): Answer => ({ data: null, error: { message: 'offline' } })

describe('fetchEventIdsWithMedia', () => {
  beforeEach(() => {
    calls.length = 0
    answers.event_media = rowsFor()
    answers.event_enrichments = rowsFor()
  })

  it('finds events whose photo is in the gallery, in an העשרה, or in both', async () => {
    answers.event_media = rowsFor('gallery', 'both')
    answers.event_enrichments = rowsFor('enrichment', 'both')
    const found = await fetchEventIdsWithMedia(['gallery', 'enrichment', 'both', 'none'])
    expect([...found].sort()).toEqual(['both', 'enrichment', 'gallery'])
  })

  it('asks only for העשרות that have an image, so text alone does not count', async () => {
    await fetchEventIdsWithMedia(['e1'])
    const enrichmentCall = calls.find((call) => call.table === 'event_enrichments')
    expect(enrichmentCall?.columns).toContain('event_enrichment_images!inner')
  })

  it('reads and filters by event_id in both sources', async () => {
    await fetchEventIdsWithMedia(['e1'])
    expect(calls.map((call) => call.table).sort()).toEqual(['event_enrichments', 'event_media'])
    for (const call of calls) {
      expect(call.filterColumn).toBe('event_id')
      expect(call.columns.split(',').map((column) => column.trim())).toContain('event_id')
    }
  })

  it('keeps what one source found when the other one fails', async () => {
    answers.event_media = failed
    answers.event_enrichments = rowsFor('enrichment')
    expect([...(await fetchEventIdsWithMedia(['enrichment']))]).toEqual(['enrichment'])

    answers.event_media = rowsFor('gallery')
    answers.event_enrichments = failed
    expect([...(await fetchEventIdsWithMedia(['gallery']))]).toEqual(['gallery'])
  })

  it('checks every event of a long list in both sources', async () => {
    const ids = Array.from({ length: 150 }, (_, index) => `e${index}`)
    answers.event_media = rowsFor('e149')
    answers.event_enrichments = rowsFor('e120')
    expect([...(await fetchEventIdsWithMedia(ids))].sort()).toEqual(['e120', 'e149'])
    expect(calls.every((call) => call.eventIds.length <= 100)).toBe(true)
  })

  it('asks nothing for an empty list', async () => {
    expect((await fetchEventIdsWithMedia([])).size).toBe(0)
    expect(calls).toEqual([])
  })
})
