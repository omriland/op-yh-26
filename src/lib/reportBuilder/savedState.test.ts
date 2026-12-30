import { describe, expect, it } from 'vitest'
import type { Report } from './report'
import { copyTitle, isSaved, savedAfterChange, sharingText } from './savedState'
import type { SavedAs } from './savedState'

const report: Report = {
  data: {
    kind: 'flexible',
    title: 'אירועים בצפון',
    period: 'this_month',
    filters: [{ field: 'district', op: 'is', values: ['צפון'] }],
    queries: [{ id: 'sum', label: 'סיכום', filters: [], measures: ['events'] }],
  },
  page: '<h1>אירועים</h1>',
  asked: ['אירועים בצפון'],
}
const mine: SavedAs = { id: 'r1', isMine: true, ownerName: 'אני', sharing: { withAll: false, managerIds: ['dana'] }, report }
const theirs: SavedAs = { ...mine, isMine: false, ownerName: 'דנה' }
const changed: Report = { ...report, page: '<h1>אחר</h1>' }

describe('a change of the report on screen', () => {
  it('keeps my report mine, and shows that the change is not saved', () => {
    const saved = savedAfterChange(mine)
    expect(saved).toEqual(mine)
    expect([isSaved(saved, report), isSaved(saved, changed)]).toEqual([true, false])
  })
  it("lets go of someone else's report, so that saving can't reach the original", () => {
    expect(savedAfterChange(theirs)).toBeNull()
  })
  it('stays unsaved when it was never saved', () => {
    expect(savedAfterChange(null)).toBeNull()
  })
})

describe('isSaved', () => {
  it('compares by value: the database returns the same data with its keys in another order', () => {
    const { kind, title, period, filters, queries } = report.data
    const [{ id, label, measures }] = queries
    const reordered: Report = { ...report, data: { queries: [{ measures, filters: [], label, id }], filters, period, title, kind } }
    expect(isSaved(mine, reordered)).toBe(true)
  })
  it('is still saved when only the talk about it went on', () => {
    expect(isSaved(mine, { ...report, asked: [...report.asked, 'תודה'] })).toBe(true)
  })
  it.each<[string, Report]>([
    ['name', { ...report, data: { ...report.data, title: 'שם חדש' } }],
    ['filters', { ...report, data: { ...report.data, filters: [] } }],
    ['queries', { ...report, data: { ...report.data, queries: [{ ...report.data.queries[0], measures: ['open'] }] } }],
    ['page', changed],
  ])('is not saved after a change of its %s', (_, shown) => {
    expect(isSaved(mine, shown)).toBe(false)
  })
  it('is not saved when there is no saved report', () => {
    expect(isSaved(null, report)).toBe(false)
  })
})

describe('copyTitle', () => {
  it('says that it is a copy, and numbers a copy of a copy', () => {
    const names = [copyTitle('אירועים')]
    names.push(copyTitle(names[0]))
    names.push(copyTitle(names[1]))
    expect(names).toEqual(['עותק של אירועים', 'עותק 2 של אירועים', 'עותק 3 של אירועים'])
  })
  it('adds the words to a name that only has them in its middle', () => {
    expect(copyTitle('דוח על עותק של מפתח')).toBe('עותק של דוח על עותק של מפתח')
  })
  it('cuts the end of a long name, because the table holds 70 characters', () => {
    const title = copyTitle('א'.repeat(70))
    expect(title).toHaveLength(70)
    expect(title).toMatch(/^עותק של א/)
  })
})

describe('sharingText', () => {
  const sharedWith = (managerIds: string[], withAll = false) => ({ isMine: true, isAbandoned: false, ownerName: 'אני', sharing: { withAll, managerIds } })
  const from = (isAbandoned: boolean) => ({ isMine: false, isAbandoned, ownerName: 'דנה כהן', sharing: { withAll: true, managerIds: [] } })

  it.each([
    ['רק שלי', sharedWith([])],
    ['משותף עם מנהל אחד', sharedWith(['a'])],
    ['משותף עם 3 מנהלים', sharedWith(['a', 'b', 'c'])],
    ['משותף עם כל המנהלים', sharedWith([], true)],
    ['מאת דנה כהן', from(false)],
    ['מאת דנה כהן, כבר לא בין המנהלים', from(true)],
  ])('says "%s"', (text, saved) => {
    expect(sharingText(saved)).toBe(text)
  })
})
