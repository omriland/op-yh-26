import { useEffect, useState } from 'react'
import {
  loadReportCaseCount,
  openingPeriodLabel,
  type ReportCaseCount,
} from '../../lib/reports/caseCounts'
import { reportKindById } from '../../lib/reports/registry'
import type { ReportKind, ReportViewer } from '../../lib/reports/types'

/** Case counts by report id. They load again each time the catalog comes back on screen. */
export function useReportCaseCounts(
  kinds: readonly ReportKind[],
  viewer: ReportViewer,
  catalogVisible: boolean,
  /** Goes up when a report action is saved, which can be just after the person went back here. */
  savedActions: number,
): Record<string, ReportCaseCount> {
  const [counts, setCounts] = useState<Record<string, ReportCaseCount>>({})
  const { userId, isAdmin } = viewer
  // Plain text, because the roles arrive as a new list whenever the browser tab gets focus again.
  const countedIds = kinds
    .filter((kind) => kind.caseCount)
    .map((kind) => kind.id)
    .join(',')

  useEffect(() => {
    if (!catalogVisible) return
    let active = true
    const countedKinds = countedIds.split(',').flatMap((id) => reportKindById(id) ?? [])
    setCounts(Object.fromEntries(countedKinds.map((kind) => [kind.id, { state: 'loading' }])))

    function setCount(reportId: string, caseCount: ReportCaseCount) {
      if (active) setCounts((current) => ({ ...current, [reportId]: caseCount }))
    }

    for (const kind of countedKinds) {
      loadReportCaseCount(kind, { userId, isAdmin })
        .then((count) => setCount(kind.id, { state: 'ready', count, period: openingPeriodLabel(kind) }))
        .catch(() => setCount(kind.id, { state: 'failed' }))
    }

    return () => {
      active = false
    }
  }, [countedIds, userId, isAdmin, catalogVisible, savedActions])

  return counts
}
