import { describe, expect, it, vi } from 'vitest'
import { readComposeRequest } from '../../../supabase/functions/_shared/reportCompose'
import type { ComposeRequest } from '../../../supabase/functions/_shared/reportCompose'
import type { ReportVocab } from '../../../supabase/functions/_shared/reportQueries'
import { composeReport } from './composeReport'
import type { ComposeProgress, Trial } from './composeReport'
import type { Report } from './report'
import { ReportError } from './reportError'

const vocab: ReportVocab = { eventTypes: [], districts: [], vehicleKinds: [] }
const data = { kind: 'flexible', title: 'דוח', period: 'this_month', filters: [], queries: [{ id: 'sum', label: 'סיכום', filters: [], measures: ['events'] }] } as Report['data']
const current: Report = { data, page: '<h1>ישן</h1>', asked: ['ראשונה'] }
const good = (page: string) => `<reply>עשיתי</reply><data>${JSON.stringify(data)}</data><page>${page}</page>`
const broken = '<reply>ניסיתי</reply><data>{'

function setup(answers: string[], trials: Trial<string>[] = [{ drawn: 'DRAWN', problems: [] }], report: Report | null = current) {
  const sent: ComposeRequest[] = []
  const progress: ComposeProgress[] = []
  const ask = vi.fn(async (request: ComposeRequest, onText: (answer: string) => void) => {
    sent.push(request)
    const answer = answers[sent.length - 1]
    onText(answer)
    return answer
  })
  const tryReport = vi.fn(async (_: Report) => trials[tryReport.mock.calls.length - 1])
  const run = () => composeReport<string>({ request: 'בקשה', chat: [], current: report, vocab, ask, tryReport, onProgress: (next) => progress.push(next) })
  return { run, ask, tryReport, sent, progress }
}

describe('composeReport', () => {
  it('asks once with the report on screen, tries the new one and remembers what was asked', async () => {
    const { run, ask, tryReport, sent } = setup([good('<h1>חדש</h1>')])
    await expect(run()).resolves.toEqual({ reply: 'עשיתי', drawn: 'DRAWN' })
    expect(ask).toHaveBeenCalledTimes(1)
    expect(sent[0]).toMatchObject({ request: 'בקשה', repair: null, current: { page: '<h1>ישן</h1>' } })
    expect(JSON.parse(sent[0].current!.data)).toEqual(data)
    expect(tryReport).toHaveBeenCalledWith({ data, page: '<h1>חדש</h1>', asked: ['ראשונה', 'בקשה'] })
  })
  it('draws nothing for an answer to a question', async () => {
    const { run, ask, tryReport } = setup(['<reply>כן</reply>'])
    await expect(run()).resolves.toEqual({ reply: 'כן', drawn: null })
    expect(ask).toHaveBeenCalledTimes(1)
    expect(tryReport).not.toHaveBeenCalled()
  })
  it('tells Claude once what did not read, and shows the repaired report', async () => {
    const { run, sent, tryReport, progress } = setup([broken, good('<p>מתוקן</p>')])
    await expect(run()).resolves.toEqual({ reply: 'עשיתי', drawn: 'DRAWN' })
    expect(sent).toHaveLength(2)
    expect(sent[1].repair!.answer).toBe(broken)
    expect(sent[1].repair!.problems.length).toBeGreaterThan(0)
    expect(sent[1].current).toEqual(sent[0].current)
    expect(tryReport).toHaveBeenCalledTimes(1)
    expect(progress.map(({ stage }) => stage)).toContain('מתקן משהו שלא עבד')
  })
  it('repairs a page that broke while it was drawn, with the error it threw', async () => {
    const { run, sent } = setup([good('<p>1</p>'), good('<p>2</p>')], [{ drawn: null, problems: ['x is not defined'] }, { drawn: 'SECOND', problems: [] }])
    await expect(run()).resolves.toMatchObject({ drawn: 'SECOND' })
    expect(sent[1].repair!.problems).toEqual(['x is not defined'])
  })
  it('gives up after one repair, so the report on screen is never replaced by a broken one', async () => {
    const fail: Trial<string> = { drawn: null, problems: ['שגיאה'] }
    const { run, ask } = setup([good('<p>1</p>'), good('<p>2</p>'), good('<p>3</p>')], [fail, fail, { drawn: 'THIRD', problems: [] }])
    await expect(run()).rejects.toBeInstanceOf(ReportError)
    expect(ask).toHaveBeenCalledTimes(2)
  })
  it('gives up when the repaired answer does not read either', async () => {
    const { run, tryReport } = setup([broken, broken])
    await expect(run()).rejects.toThrow('השארתי את הדוח כמו שהיה')
    expect(tryReport).not.toHaveBeenCalled()
  })
  it('treats an answer with neither words nor a report as broken', async () => {
    const { run, ask } = setup(['בסדר, הנה הדוח', '<reply>הנה</reply>'])
    await expect(run()).resolves.toEqual({ reply: 'הנה', drawn: null })
    expect(ask).toHaveBeenCalledTimes(2)
  })
  it('sends repair requests that the server accepts', async () => {
    const { run, sent } = setup([broken, good('<p>a</p>')])
    await run()
    for (const request of sent) expect(readComposeRequest(request)).not.toHaveProperty('error')
  })
  it('can still repair when Claude wrote no text at all', async () => {
    // Possible when the model spends all of its tokens before writing.
    const { run, sent } = setup(['', good('<p>a</p>')])
    await run()
    expect(readComposeRequest(sent[1])).not.toHaveProperty('error')
  })
  it('stops at once when the manager stops: no repair and nothing drawn', async () => {
    const stopped = new DOMException('stopped', 'AbortError')
    const ask = vi.fn(async () => Promise.reject(stopped))
    const tryReport = vi.fn()
    await expect(composeReport({ request: 'א', chat: [], current, vocab, ask, tryReport, onProgress: () => {} })).rejects.toBe(stopped)
    expect(ask).toHaveBeenCalledTimes(1)
    expect(tryReport).not.toHaveBeenCalled()
  })
})

describe('composeReport: the chat, progress and replies', () => {
  const noReply = `<data>${JSON.stringify(data)}</data><page><p>a</p></page>`
  const drawAll = async () => ({ drawn: 'DRAWN', problems: [] as [] })

  it('sends what was said before, also with the repair', async () => {
    const chat = [{ role: 'user' as const, text: 'דוח אירועים' }, { role: 'assistant' as const, text: 'בניתי' }]
    const sent: ComposeRequest[] = []
    const ask = async (request: ComposeRequest) => (sent.push(request), sent.length === 1 ? broken : good('<p>a</p>'))
    await composeReport({ request: 'בקשה', chat, current, vocab, ask, tryReport: drawAll, onProgress: () => {} })
    expect(sent.map((request) => request.chat)).toEqual([chat, chat])
  })
  it('shows the reply and the stage while the answer and its repair are written', async () => {
    const progress: ComposeProgress[] = []
    const streams = [['<reply>בונה', '<reply>ניסיתי</reply><data>{'], ['<reply>מסדר</reply><data>', good('<p>a</p>')]]
    const ask = async (_: ComposeRequest, onText: (answer: string) => void) => {
      const stream = streams.shift()!
      stream.forEach(onText)
      return stream.at(-1)!
    }
    await composeReport({ request: 'בקשה', chat: [], current, vocab, ask, tryReport: drawAll, onProgress: (next) => progress.push(next) })
    expect(progress).toEqual([
      { reply: 'בונה', stage: 'חושב' },
      { reply: 'ניסיתי', stage: 'בוחר את הנתונים' },
      { reply: 'ניסיתי', stage: 'מתקן משהו שלא עבד' },
      { reply: 'מסדר', stage: 'מתקן משהו שלא עבד' },
      { reply: 'עשיתי', stage: 'מתקן משהו שלא עבד' },
    ])
  })
  it.each([
    ['the first answer', [noReply]],
    ['the repaired answer', [broken, noReply]],
  ])('says the report is ready when %s has a report and no reply', async (_, answers) => {
    await expect(setup(answers).run()).resolves.toEqual({ reply: 'הדוח מוכן.', drawn: 'DRAWN' })
  })
  it.each(['', ' \n '])('quotes something the server accepts when the first answer was %j', async (empty) => {
    const { run, sent } = setup([empty, good('<p>a</p>')])
    await run()
    expect(sent[1].repair!.answer.trim()).not.toBe('')
    expect(readComposeRequest(sent[1])).toMatchObject({ repair: { answer: sent[1].repair!.answer } })
  })
})
