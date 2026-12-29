import { afterEach, describe, expect, it, vi } from 'vitest'
import { downloadCsv } from '../reports/csv'
import type { GroupData, ListData, TotalData } from './pageData'
import { queryCsv } from './reportCsv'

const list = (values: (string | number)[]): ListData => ({ kind: 'list', source: 'events', label: '', names: values.map((_, place) => `h${place}`), total: 1, rows: [{ values }] })
const bodyOf = (values: (string | number)[]) => queryCsv(list(values)).split('\r\n').slice(1).join('\r\n')

afterEach(() => vi.unstubAllGlobals())

describe('queryCsv', () => {
  it('quotes commas, quotes and line breaks', () => {
    expect(bodyOf(['א, ב', 'ק"מ', 'שורה\nשנייה', 'רגיל'])).toBe('"א, ב","ק""מ","שורה\nשנייה",רגיל')
  })
  it.each(['=HYPERLINK(1)', '+972501234567', '-2+3', '@SUM(A1)', '\t=1'])('keeps a sheet from running %j as a formula', (text) => {
    expect(bodyOf([text])).toBe(`'${text}`)
  })
  it('guards a text that begins with a carriage return', () => {
    // The cell is also quoted, because it holds a line break.
    expect(bodyOf(['\r=1'])).toBe(`"'\r=1"`)
  })
  it('leaves real numbers as numbers, also below zero', () => {
    expect(bodyOf([-5, 0, 12.5])).toBe('-5,0,12.5')
  })
  it('guards the names of rows and of split columns', () => {
    const data: GroupData = {
      kind: 'group', label: '', by: 'מתנדב', names: ['אירועים'], measures: ['events'], series: ['=b', 'ג'], seriesKeys: ['b', 'c'], total: 1, whole: [9], averages: [], rowsSum: [9], overlapping: [],
      rows: [{ key: 'a', label: '=a', values: [9], parts: [4, 5] }],
    }
    expect(queryCsv(data)).toBe("מתנדב,'=b,ג\r\n'=a,4,5")
  })
  it('writes totals as one row under the names of the measures', () => {
    const data: TotalData = { kind: 'total', label: '', names: { events: 'אירועים', open: 'פתוחים' }, values: { events: 3, open: 0 }, previous: {}, previousText: '' }
    expect(queryCsv(data)).toBe('אירועים,פתוחים\r\n3,0')
  })
  it('downloads with a byte order mark, so Excel reads the Hebrew', async () => {
    let file: Blob | undefined
    vi.stubGlobal('document', { createElement: () => ({ click: () => {} }) })
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => ((file = blob as Blob), 'blob:x'))
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    downloadCsv('דוח.csv', queryCsv(list(['שלום'])))
    const bytes = new Uint8Array(await file!.arrayBuffer())
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    expect(new TextDecoder().decode(bytes)).toBe('h0\r\nשלום')
    vi.restoreAllMocks()
  })
})
