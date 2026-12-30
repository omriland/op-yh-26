import type { Report } from './report'
import type { SavedReport, Sharing } from './savedReports'

/** The saved report that the one on screen belongs to. */
export type SavedAs = {
  id: string
  isMine: boolean
  ownerName: string
  sharing: Sharing
  /** The report as it was last saved. */
  report: Report
}

const MAX_TITLE_CHARS = 70
const COPY_START = /^עותק(?: (\d+))? של /

/** A change to somebody else's report never touches theirs: from here on it is a new report. */
export function savedAfterChange(saved: SavedAs | null): SavedAs | null {
  return saved?.isMine ? saved : null
}

/** The database keeps the data with its keys in an order of its own. */
const inKeyOrder = (_: string, value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([first], [second]) => (first < second ? -1 : 1)))
    : value
const asText = (value: unknown) => JSON.stringify(value, inKeyOrder)

export function isSaved(saved: SavedAs | null, shown: Report): boolean {
  return saved !== null && saved.report.page === shown.page && asText(saved.report.data) === asText(shown.data)
}

/** A copy of a copy is numbered, so that no two of them share a name. */
export function copyTitle(title: string): string {
  const copied = COPY_START.exec(title)
  const name = copied ? `עותק ${Number(copied[1] ?? 1) + 1} של ${title.slice(copied[0].length)}` : `עותק של ${title}`
  return name.slice(0, MAX_TITLE_CHARS).trim()
}

export function sharingText({ isMine, ownerName, isAbandoned, sharing }: Pick<SavedReport, 'isMine' | 'ownerName' | 'isAbandoned' | 'sharing'>): string {
  if (!isMine) return isAbandoned ? `מאת ${ownerName}, כבר לא בין המנהלים` : `מאת ${ownerName}`
  if (sharing.withAll) return 'משותף עם כל המנהלים'
  const count = sharing.managerIds.length
  if (count === 0) return 'רק שלי'
  return count === 1 ? 'משותף עם מנהל אחד' : `משותף עם ${count} מנהלים`
}
