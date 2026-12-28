import { describe, expect, it } from 'vitest'
import type { ResolvedQuery } from '../../../supabase/functions/_shared/reportQueries'
import { basisQueries, readComposeStream } from './reportApi'
import { ReportError } from './reportError'

const bytes = (text: string) => new TextEncoder().encode(text)
const lines = (...values: object[]) => values.map((value) => `${JSON.stringify(value)}\n`).join('')

function stream(chunks: Uint8Array[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(chunk))
      controller.close()
    },
  })
}
async function read(...chunks: (string | Uint8Array)[]) {
  const heard: string[] = []
  const answer = await readComposeStream(stream(chunks.map((chunk) => (typeof chunk === 'string' ? bytes(chunk) : chunk))), (text) => heard.push(text))
  return { answer, heard }
}

describe('readComposeStream', () => {
  const whole = lines({ text: '<reply>של' }, { text: 'ום</reply>' }, { stop: 'complete' })

  it('puts the answer together and reports it as it grows', async () => {
    await expect(read(whole)).resolves.toEqual({ answer: '<reply>שלום</reply>', heard: ['<reply>של', '<reply>שלום</reply>'] })
  })
  it('reads the same answer when the bytes are split anywhere, also inside a Hebrew letter', async () => {
    const all = bytes(whole)
    const { answer } = await read(...Array.from(all, (byte) => new Uint8Array([byte])))
    expect(answer).toBe('<reply>שלום</reply>')
  })
  it('reads a last line without a line break', async () => {
    await expect(read(whole.trimEnd())).resolves.toMatchObject({ answer: '<reply>שלום</reply>' })
  })
  it('returns a cut answer, so that it can be repaired', async () => {
    await expect(read(lines({ text: '<page>' }, { stop: 'cut' }))).resolves.toMatchObject({ answer: '<page>' })
  })
  it.each([
    ['timeout', 'Claude לא ענה בזמן'],
    ['model_error', 'הבקשה לא הצליחה'],
  ])('fails with words for the manager on the error line %s', async (error, words) => {
    await expect(read(lines({ text: 'חצי' }, { error }))).rejects.toThrow(words)
  })
  it('fails when Claude refused', async () => {
    await expect(read(lines({ stop: 'refused' }))).rejects.toThrow('לא יכול לעזור')
  })
  it('does not take half an answer for an answer', async () => {
    await expect(read(lines({ text: '<reply>חצי' }))).rejects.toBeInstanceOf(ReportError)
    await expect(read('')).rejects.toBeInstanceOf(ReportError)
    await expect(read(whole.slice(0, -10))).rejects.toThrow()
  })
})

describe('basisQueries', () => {
  const north: ResolvedQuery['filters'] = [{ field: 'district', op: 'is', values: ['צפון'] }]
  const query = (more: Partial<ResolvedQuery>): ResolvedQuery => ({
    id: 'q', label: '', filters: [], from: '2026-12-01', to: '2026-12-28', measures: ['events'], ...more,
  })
  it('counts a kind once, with the dates and filters its queries share', () => {
    const queries = [query({ id: 'a', filters: north }), query({ id: 'b', filters: north, measures: ['vehicles'] }), query({ id: 'c', measures: ['shifts'] })]
    expect(basisQueries(queries).map(({ source, query: { from, to, filters, measures } }) => ({ source, from, to, filters, measures }))).toEqual([
      { source: 'events', from: '2026-12-01', to: '2026-12-28', filters: north, measures: ['events'] },
      { source: 'shifts', from: '2026-12-01', to: '2026-12-28', filters: [], measures: ['shifts'] },
    ])
  })
  it('gives no count for a kind that is counted over two periods or two districts', () => {
    expect(basisQueries([query({}), query({ from: '2026-11-01', to: '2026-11-30' })])).toEqual([])
    expect(basisQueries([query({}), query({ filters: north })])).toEqual([])
  })
})
