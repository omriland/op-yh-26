import { describe, expect, it } from 'vitest'
import type { Report } from './report'
import { versionLines, versionNumber } from './versionList'

const reportWith = (page: string): Report => ({
  data: { kind: 'flexible', title: 'אירועים בצפון', period: 'this_month', filters: [], queries: [] },
  page,
  asked: [],
})
const first = { id: 1, report: reportWith('<h1>א</h1>') }
const second = { id: 2, report: reportWith('<h1>ב</h1>') }
const third = { id: 3, report: reportWith('<h1>ג</h1>') }
const listed = [
  { version: first, cause: 'אירועים בצפון' },
  { version: second, cause: 'תוסיף גרף' },
  { version: third, cause: 'הסרת הסינון „צפון”' },
]

describe('versionLines', () => {
  it('puts the newest first, numbered by the order they were made', () => {
    expect(versionLines(listed, third.report).map(({ number, cause }) => [number, cause])).toEqual([
      [3, 'הסרת הסינון „צפון”'],
      [2, 'תוסיף גרף'],
      [1, 'אירועים בצפון'],
    ])
  })
  it('marks only the version on the screen, also after going back to an older one', () => {
    expect(versionLines(listed, first.report).filter(({ isShown }) => isShown).map(({ version }) => version)).toEqual([first])
  })
  it('leaves the given list as it was', () => {
    versionLines(listed, first.report)
    expect(listed.map(({ version }) => version.id)).toEqual([1, 2, 3])
  })
})

describe('two versions that look the same', () => {
  const twin = { id: 4, report: reportWith('<h1>ב</h1>') }
  const withTwin = [...listed, { version: twin, cause: 'שוב' }]
  it('are marked and numbered apart', () => {
    expect(versionLines(withTwin, twin.report).filter(({ isShown }) => isShown).map(({ number }) => number)).toEqual([4])
    expect(versionNumber(withTwin, twin.report)).toBe(4)
  })
})

describe('versionNumber', () => {
  it('keeps the number of a version that was drawn again', () => {
    const drawnAgain = { ...second, id: 9 }
    expect(versionNumber(listed, drawnAgain.report)).toBe(2)
  })
})
