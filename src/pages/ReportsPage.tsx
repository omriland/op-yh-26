import { useMemo, useState } from 'react'
import { BarChart3, Search } from 'lucide-react'
import { EmptyState } from '../components/ui/EmptyState'
import { Button } from '../components/ui/Button'
import { ReportBuilder } from '../components/reports/builder/ReportBuilder'
import { ReportCatalogCard } from '../components/reports/ReportCatalogCard'
import { ReportRunner } from '../components/reports/ReportRunner'
import { LegacyReportArchive } from '../components/reports/LegacyReportArchive'
import { useReportCaseCounts } from '../components/reports/useReportCaseCounts'
import { useAuth } from '../lib/auth'
import { canViewLegacyEventArchive, visibleReportKinds } from '../lib/reports/access'
import { filterReportCatalog } from '../lib/reports/librarySearch'
import { REPORT_KINDS, reportKindById } from '../lib/reports/registry'

type ReportsPageProps = {
  asTable: boolean
  onOpenEvent: (eventId: string) => void
}

export function ReportsPage({ asTable, onOpenEvent }: ReportsPageProps) {
  const { roles, profile, user } = useAuth()
  const [reportId, setReportId] = useState<string | null>(null)
  const [showLegacy, setShowLegacy] = useState(false)
  const [query, setQuery] = useState('')
  const [savedActions, setSavedActions] = useState(0)
  const kinds = visibleReportKinds(REPORT_KINDS, roles)
  const kind = reportId ? reportKindById(reportId) : undefined
  const allowed = Boolean(kind && kinds.some((item) => item.id === kind.id))
  const filtered = useMemo(() => filterReportCatalog(kinds, query), [kinds, query])
  const isAdmin = roles.includes('admin')
  const canLegacy = canViewLegacyEventArchive(roles)
  const viewer = useMemo(
    () => ({
      userId: profile?.id ?? user?.id ?? '',
      isAdmin,
    }),
    [profile?.id, user?.id, isAdmin],
  )
  const caseCounts = useReportCaseCounts(kinds, viewer, reportId === null && !showLegacy, savedActions)

  if (allowed && kind) {
    return (
      <ReportRunner
        key={kind.id}
        kind={kind}
        viewer={viewer}
        asTable={asTable}
        onBack={() => setReportId(null)}
        onOpenEvent={onOpenEvent}
        onActionSaved={() => setSavedActions((count) => count + 1)}
      />
    )
  }

  if (showLegacy && canLegacy) {
    return <LegacyReportArchive onBack={() => setShowLegacy(false)} />
  }

  const canBuild = isAdmin || roles.includes('super_admin')
  const catalog = (
    <div className="stack-4">
      <div className="page-head">
        <div>
          {canBuild ? <h2 className="t-title">דוחות קבועים</h2> : <h1 className="t-title">דוחות וסטטיסטיקות</h1>}
        </div>
      </div>

      {kinds.length === 0 ? (
        <EmptyState
          icon={<BarChart3 size={40} strokeWidth={1.75} aria-hidden="true" />}
          title="אין דוחות להצגה"
        />
      ) : (
        <>
          <div className="admin-toolbar">
            <label className="search-field">
              <Search size={20} strokeWidth={1.75} aria-hidden="true" />
              <span className="visually-hidden">חיפוש דוחות</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="שם דוח או תיאור"
              />
            </label>
          </div>

          {filtered.length === 0 && !canLegacy ? (
            <EmptyState
              icon={<Search size={40} strokeWidth={1.75} aria-hidden="true" />}
              title="לא נמצאו דוחות תואמים"
              action={
                <Button variant="ghost" onClick={() => setQuery('')}>
                  ניקוי חיפוש
                </Button>
              }
            />
          ) : (
            <ul className="report-catalog">
              {filtered.map((item, index) => (
                <li key={item.id}>
                  <ReportCatalogCard
                    id={item.id}
                    title={item.title}
                    includes={item.includes}
                    index={index}
                    caseCount={caseCounts[item.id]}
                    onOpen={() => setReportId(item.id)}
                  />
                </li>
              ))}
              {canLegacy && (
                <li>
                  <ReportCatalogCard
                    id="legacy_event_archive"
                    title="ארכיון דוחות אירוע"
                    includes="שחזור דוח אירוע מהמערכת הישנה (מתוך גיבוי הנתונים)"
                    index={filtered.length}
                    onOpen={() => setShowLegacy(true)}
                  />
                </li>
              )}
            </ul>
          )}
        </>
      )}
    </div>
  )

  return canBuild ? <ReportBuilder myId={viewer.userId} onOpenEvent={onOpenEvent}>{catalog}</ReportBuilder> : catalog
}
