import { describe, expect, it } from 'vitest'
import type { ReportVocab } from '../../../supabase/functions/_shared/reportQueries'
import type { Report } from './report'
import { answerStage, readReportAnswer, replyOf } from './reportAnswer'

const vocab: ReportVocab = { eventTypes: ['תאונה'], districts: ['צפון'], vehicleKinds: ['אופנוע'] }
const data = { kind: 'flexible', title: 'דוח', period: 'this_month', filters: [], queries: [{ id: 'sum', label: 'סיכום', filters: [], measures: ['events'] }] }
const current: Report = { data: data as Report['data'], page: '<h1>ישן</h1><p>שורה</p><p>שורה</p>', asked: ['דוח אירועים'] }
/** A report whose page still shows a query that the system no longer knows. */
const withFuel: Report = {
  ...current,
  page: `${current.page}<b data-n="fuel.km"></b>`,
  missing: [{ id: 'fuel', label: 'צריכת דלק', query: { id: 'fuel', measures: ['fuel'] } }],
}
const dataPart = (value: unknown) => `<data>${JSON.stringify(value)}</data>`
const read = (answer: string, report: Report | null = current) => readReportAnswer(answer, report, vocab)

describe('readReportAnswer', () => {
  it('builds a new report from data and page', () => {
    const { reply, report, problems } = read(`<reply>בניתי</reply>\n${dataPart(data)}\n<page>\n<h1>חדש</h1>\n</page>`, null)
    expect(problems).toEqual([])
    expect(reply).toBe('בניתי')
    expect(report).toEqual({ data, page: '<h1>חדש</h1>', asked: [] })
  })
  it('accepts data wrapped in a code fence', () => {
    const { report, problems } = read(`<data>\n\`\`\`json\n${JSON.stringify(data)}\n\`\`\`\n</data><page><p>a</p></page>`, null)
    expect(problems).toEqual([])
    expect(report?.data.title).toBe('דוח')
  })
  it('reads data that is written after the page', () => {
    const { report, problems } = read(`<page><h1>חודש שעבר</h1></page>${dataPart({ ...data, period: 'last_month' })}`)
    expect(problems).toEqual([])
    expect([report?.data.period, report?.page]).toEqual(['last_month', '<h1>חודש שעבר</h1>'])
  })
  it('changes nothing for an answer of words only', () => {
    expect(read('<reply>אין לנו נתוני דלק</reply>')).toEqual({ reply: 'אין לנו נתוני דלק', report: null, problems: [] })
  })
  it('keeps the page when only the data changed, and the data when only the page changed', () => {
    const newData = read(dataPart({ ...data, title: 'אחר' }))
    expect(newData.report).toMatchObject({ page: current.page, data: { title: 'אחר' }, asked: ['דוח אירועים'] })
    const newPage = read('<page><h1>עיצוב</h1></page>')
    expect(newPage.report).toMatchObject({ page: '<h1>עיצוב</h1>', data })
  })
  it('applies several edits in order, and puts the new text as written', () => {
    const { report, problems } = read('<edit><old><h1>ישן</h1></old><new><h1>$& עלות $1</h1></new></edit><edit><old>עלות</old><new>סכום</new></edit>')
    expect(problems).toEqual([])
    expect(report?.page).toBe('<h1>$& סכום $1</h1><p>שורה</p><p>שורה</p>')
  })
  it.each([
    ['is not on the page', '<edit><old>אין כזה</old><new>x</new></edit>'],
    ['is on the page twice', '<edit><old><p>שורה</p></old><new>x</new></edit>'],
    ['is empty', '<edit><old></old><new>x</new></edit>'],
    ['is cut in the middle', '<edit><old><h1>ישן</h1></old><new><h1>חד'],
  ])('uses nothing of an answer whose edit %s', (_, edit) => {
    const { report, problems } = read(`<edit><old>ישן</old><new>טוב</new></edit>${edit}`)
    expect(report).toBeNull()
    expect(problems).toHaveLength(1)
  })
  it.each([
    ['cut data', '<data>{"kind":"flexible"', 'ה-data נקטע באמצע'],
    ['cut page', `${dataPart(data)}<page><h1>חצי`, 'ה-page נקטע באמצע'],
    ['data that is not JSON', '<data>{kind:}</data>', 'ה-data אינו JSON תקין'],
    ['an unknown measure', dataPart({ ...data, queries: [{ id: 'sum', measures: ['fuel'] }] }), 'fuel'],
  ])('gives no report for %s, and says why', (_, answer, why) => {
    const { report, problems } = read(answer)
    expect(report).toBeNull()
    expect(problems[0]).toContain(why)
  })
  it('keeps the whole page when its code holds the closing tag as text', () => {
    const page = `<script>const end = '</page>'</script><p>סוף</p>`
    expect(read(`<page>${page}</page>`)).toMatchObject({ problems: [], report: { page } })
  })
  it('does not take text inside the page for the data', () => {
    const page = `<script>const s = '<data>{"title":"מזויף"}</data>'</script>`
    const { report, problems } = read(`<page>${page}</page>`)
    expect(problems).toEqual([])
    expect(report).toMatchObject({ data: { title: 'דוח' }, page })
  })
  it.each([
    ['the page', '<page><h1>חדש</h1><b data-n="fuel.km"></b></page>'],
    ['the data', dataPart({ ...data, title: 'אחר' })],
    ['a part of the page', '<edit><old>ישן</old><new>חדש</new></edit>'],
  ])('still knows which queries are missing after a change of %s', (_, answer) => {
    expect(read(answer, withFuel).report?.missing).toEqual(withFuel.missing)
  })
  it.each([
    ['the new page does not use it', '<page><h1>חדש</h1></page>'],
    ['an edit took it off the page', '<edit><old><b data-n="fuel.km"></b></old><new></new></edit>'],
    ['a new query has its id', dataPart({ ...data, queries: [{ ...data.queries[0], id: 'fuel' }] })],
  ])('forgets a missing query when %s', (_, answer) => {
    const { report, problems } = read(answer, withFuel)
    expect(problems).toEqual([])
    expect(report).not.toBeNull()
    expect(report?.missing ?? []).toEqual([])
  })
  it('forgets a missing query that was taken off, although a measure of another query has the same name', () => {
    const page = '<b data-n="fuel.0"></b><b data-n="sum.fuel"></b>'
    const { report } = read('<edit><old><b data-n="fuel.0"></b></old><new></new></edit>', { ...withFuel, page })
    expect(report?.page).toBe('<b data-n="sum.fuel"></b>')
    expect(report?.missing).toBeUndefined()
  })
  it('keeps a missing query that the page never names whole, because its code may build the name', () => {
    const page = "<p>ישן</p><script>R.chart('#c', 'bar', 'fu' + 'el')</script>"
    expect(read('<edit><old>ישן</old><new>חדש</new></edit>', { ...withFuel, page }).report?.missing).toEqual(withFuel.missing)
  })
  it('needs both halves for a first report', () => {
    expect(read('<page><p>a</p></page>', null)).toMatchObject({ report: null, problems: ['חסר data'] })
    expect(read(dataPart(data), null)).toMatchObject({ report: null, problems: ['חסר page'] })
  })
})

describe('what the manager sees while Claude writes', () => {
  it('shows the reply as it grows, without half a tag', () => {
    expect(replyOf('<re')).toBe('')
    expect(replyOf('<reply>בונה את')).toBe('בונה את')
    expect(replyOf('<reply>בניתי</rep')).toBe('בניתי')
    expect(replyOf('<reply>בניתי</reply><data>{')).toBe('בניתי')
  })
  it('cuts a reply to 800 characters', () => {
    expect(replyOf(`<reply>${'א'.repeat(801)}</reply>`)).toBe('א'.repeat(800))
  })
  it('names the part being written', () => {
    expect(['<reply>', '<reply>x</reply><data>', '<data></data><page>', '<edit>'].map(answerStage))
      .toEqual(['חושב', 'בוחר את הנתונים', 'מעצב את הדוח', 'משנה את הדוח'])
  })
})
