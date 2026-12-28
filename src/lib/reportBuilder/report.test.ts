import { describe, expect, it } from 'vitest'
import { isFilterNamed, retitled } from './report'
import type { Report } from './report'

const report = (title: string, label: string, page: string): Report => ({
  data: {
    kind: 'flexible',
    title,
    filters: [{ field: 'district', op: 'is', values: ['צפון'] }, { field: 'weekday', op: 'is', values: ['5', '6'] }, { field: 'shift_kind', op: 'is', values: ['morning'] }],
    queries: [{ id: 'q', label, filters: [], measures: ['events'] }],
  },
  page,
  asked: [],
})

describe('isFilterNamed', () => {
  it('finds the value in the title, in the name of a table and in the page', () => {
    expect(isFilterNamed(report('אירועים בצפון', '', ''), 0)).toBe(true)
    expect(isFilterNamed(report('', 'שלוחת צפון', ''), 0)).toBe(true)
    expect(isFilterNamed(report('', '', '<h1>צפון</h1>'), 0)).toBe(true)
  })
  it('looks for the value as a person reads it, and only for the filter that was asked about', () => {
    // The filter holds "morning".
    expect(isFilterNamed(report('משמרות בוקר', '', ''), 2)).toBe(true)
    expect(isFilterNamed(report('משמרות בוקר', '', ''), 0)).toBe(false)
  })
  it('takes for granted that days and hours are named, because a weekend is not written as two days', () => {
    expect(isFilterNamed(report('סוף השבוע', '', ''), 1)).toBe(true)
  })
})

describe('retitled', () => {
  const OLD = 'חילוץ & גרירה "צפון"'
  const rename = (page: string, title = 'שם חדש') => retitled(report(OLD, 'סיכום', page), title)

  it.each([
    ['as it is', `<h1>${OLD}</h1>`, '<h1>שם חדש</h1>'],
    ['with every sign as an entity', '<h1>חילוץ &amp; גרירה &quot;צפון&quot;</h1>', '<h1>שם חדש</h1>'],
    ['with only the & as an entity', '<h1>חילוץ &amp; גרירה "צפון"</h1>', '<h1>שם חדש</h1>'],
    ['with attributes and spaces around it', `<h1 class="top" id="t">\n  ${OLD} </h1>`, '<h1 class="top" id="t">\n  שם חדש </h1>'],
  ])('changes a heading that says the old name %s', (_, page, expected) => {
    const renamed = rename(page)
    expect(renamed.data.title).toBe('שם חדש')
    expect(renamed.page.replace(/\s+/g, '')).toBe(expected.replace(/\s+/g, ''))
  })
  it('leaves other headings, other text and the rest of the report as they were', () => {
    const rest = `<h1>${OLD} בדצמבר</h1><h2>${OLD}</h2><p>${OLD}</p><script>const a = '$&'</script>`
    const before = report(OLD, 'סיכום', `<h1>${OLD}</h1>${rest}`)
    const copy = structuredClone(before)
    expect(retitled(before, 'שם חדש')).toEqual({ ...copy, data: { ...copy.data, title: 'שם חדש' }, page: `<h1>שם חדש</h1>${rest}` })
    expect(before).toEqual(copy)
  })
  it.each([
    ['<b>מודגש</b> & עוד', '<h1>&lt;b&gt;מודגש&lt;/b&gt; &amp; עוד</h1>'],
    ['מחיר $1 $$ $`', '<h1>מחיר $1 $$ $`</h1>'],
    ['סימן $& כאן', '<h1>סימן $&amp; כאן</h1>'],
  ])('writes the new name %s as text', (title, expected) => {
    const renamed = rename(`<h1>${OLD}</h1>`, title)
    expect([renamed.data.title, renamed.page]).toEqual([title, expected])
  })
})
