import { Check } from 'lucide-react'
import { formatNumber } from '../../lib/format'
import type { ReportCaseCount } from '../../lib/reports/caseCounts'

/** The box in the corner of a report card. It is filled only when cases wait in the report. */
export function ReportCaseCountBox({ caseCount }: { caseCount: ReportCaseCount }) {
  if (caseCount.state === 'loading') {
    return (
      <span className="report-case-count report-case-count--loading">
        <span className="visually-hidden">סופר מקרים…</span>
      </span>
    )
  }
  if (caseCount.state === 'failed') {
    return <span className="report-case-count report-case-count--quiet t-caption">הספירה נכשלה</span>
  }
  if (caseCount.count === 0) {
    return (
      <span className="report-case-count report-case-count--quiet">
        <Check size={24} strokeWidth={2} aria-hidden="true" />
        <span className="t-label">אין לטיפול</span>{' '}
        <span className="t-caption">{caseCount.period}</span>
      </span>
    )
  }
  return (
    <span className="report-case-count report-case-count--waiting">
      <span className="report-case-count__number">{formatNumber(caseCount.count)}</span>{' '}
      <span className="t-label">לטיפול</span>{' '}
      <span className="t-caption">{caseCount.period}</span>
    </span>
  )
}
