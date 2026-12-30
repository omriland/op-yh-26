import type { Report } from './report'

/** One version of the report on screen. */
export type ListedVersion<Version extends { report: Report }> = {
  version: Version
  /** What brought it: the manager's request, or a button they pressed. */
  cause: string
  /** The version it was made from, which is not always the one listed before it. */
  before: Version | null
}

export type VersionLine<Version> = { version: Version; number: number; cause: string; isShown: boolean }

/** The number a manager knows a version by. Going back to a version draws it again, but its report stays the same one. */
export function versionNumber(listed: Pick<ListedVersion<{ report: Report }>, 'version'>[], report: Report): number {
  return listed.findIndex(({ version }) => version.report === report) + 1
}

/** The lines of the versions menu, the newest first. */
export function versionLines<Version extends { report: Report }>(listed: Omit<ListedVersion<Version>, 'before'>[], shown: Report): VersionLine<Version>[] {
  return listed.map(({ version, cause }, place) => ({ version, number: place + 1, cause, isShown: version.report === shown })).reverse()
}
