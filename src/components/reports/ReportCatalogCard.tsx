import type { LucideIcon } from 'lucide-react'
import {
  AlertTriangle,
  Archive,
  BarChart3,
  ChevronLeft,
  ClipboardList,
  Copy,
  Fuel,
  Gauge,
  GitCompareArrows,
  Users,
} from 'lucide-react'
import { caseCountLabel, type ReportCaseCount } from '../../lib/reports/caseCounts'

const OPEN_LABEL = 'לפתיחת הדוח'

/** Matches the service-card palette: red → white → gray → blue, then repeat. */
export const REPORT_CATALOG_VARIANTS = ['red', 'default', 'gray', 'blue'] as const
export type ReportCatalogVariant = (typeof REPORT_CATALOG_VARIANTS)[number]

const ICONS: Record<string, LucideIcon> = {
  open_documentation: ClipboardList,
  events_by_responder: Users,
  km_discrepancy: GitCompareArrows,
  km_exceptions: Gauge,
  duplicate_events: Copy,
  fuel_allocate: Fuel,
  fuel_usage: BarChart3,
  legacy_event_archive: Archive,
}

type ReportCatalogCardProps = {
  id: string
  title: string
  includes: string
  /** 0-based position in the visible catalog — drives repeating color cycle. */
  index: number
  onOpen: () => void
  /** Force a palette slot (Fuel Mgmt uses white `default` only). */
  variant?: ReportCatalogVariant
  ctaLabel?: string
  /** Only for reports that show how many cases wait in them. */
  caseCount?: ReportCaseCount
}

export function reportCatalogIcon(id: string): LucideIcon {
  return ICONS[id] ?? AlertTriangle
}

export function reportCatalogVariant(index: number): ReportCatalogVariant {
  return REPORT_CATALOG_VARIANTS[index % REPORT_CATALOG_VARIANTS.length]!
}

export function ReportCatalogCard({
  id,
  title,
  includes,
  index,
  onOpen,
  variant: forcedVariant,
  ctaLabel = OPEN_LABEL,
  caseCount,
}: ReportCatalogCardProps) {
  const Icon = reportCatalogIcon(id)
  const variant = forcedVariant ?? reportCatalogVariant(index)

  return (
    <button
      type="button"
      className={`report-catalog-card report-catalog-card--${variant}`}
      onClick={onOpen}
    >
      <span className="report-catalog-card__copy">
        <span className="report-catalog-card__title t-section">{title}</span>
        <span className="report-catalog-card__includes t-body">{includes}</span>
        {caseCount ? <CaseCountLine caseCount={caseCount} /> : null}
        <span className="report-catalog-card__cta t-body-strong">
          {ctaLabel}
          <ChevronLeft size={16} strokeWidth={1.75} aria-hidden="true" />
        </span>
      </span>
      <Icon
        className="report-catalog-card__glyph"
        size={160}
        strokeWidth={1.25}
        aria-hidden="true"
      />
    </button>
  )
}

function CaseCountLine({ caseCount }: { caseCount: ReportCaseCount }) {
  if (caseCount.state === 'loading') {
    return <span className="report-catalog-card__count t-body">סופר מקרים…</span>
  }
  if (caseCount.state === 'failed') {
    return <span className="report-catalog-card__count t-body">לא הצלחנו לספור את המקרים</span>
  }
  return (
    <span className="report-catalog-card__count">
      <span className="t-section">{caseCountLabel(caseCount.count)}</span>{' '}
      <span className="t-body">{caseCount.period}</span>
    </span>
  )
}
