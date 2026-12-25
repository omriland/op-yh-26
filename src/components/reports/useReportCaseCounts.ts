import { useEffect, useState } from 'react'
import {
  loadReportCaseCount,
  openingPeriodLabel,
  type ReportCaseCount,
} from '../../lib/reports/caseCounts'
import type { ReportKind, ReportViewer } from '../../lib/reports/types'

/** Case counts by report id. They load again each time the catalog comes back on screen. */
export function useReportCaseCounts(
  kinds: readonly ReportKind[],
  viewer: ReportViewer,
  catalogVisible: boolean,
): Record<string, ReportCaseCount> {
  const [counts, setCounts] = useState<Record<string, ReportCaseCount>>({})

  useEffect(() => {
    if (!catalogVisible) return
    let active = true
    const countedKinds = kinds.filter((kind) => kind.caseCount)
    setCounts(Object.fromEntries(countedKinds.map((kind) => [kind.id, { state: 'loading' }])))

    function setCount(reportId: string, caseCount: ReportCaseCount) {
      if (active) setCounts((current) => ({ ...current, [reportId]: caseCount }))
    }

    for (const kind of countedKinds) {
      loadReportCaseCount(kind, viewer)
        .then((count) => setCount(kind.id, { state: 'ready', count, period: openingPeriodLabel(kind) }))
        .catch(() => setCount(kind.id, { state: 'failed' }))
    }

    return () => {
      active = false
    }
  }, [kinds, viewer, catalogVisible])

  return counts
}
