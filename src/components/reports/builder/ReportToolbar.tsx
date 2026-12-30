import { Copy, Save, Share2, Undo2, X } from 'lucide-react'
import { filterText, showRange } from '../../../lib/reportBuilder/pageData'
import { REPORT_KIND_LABELS } from '../../../lib/reportBuilder/report'
import { sharingText } from '../../../lib/reportBuilder/savedState'
import type { SavedAs } from '../../../lib/reportBuilder/savedState'
import type { ListedVersion } from '../../../lib/reportBuilder/versionList'
import { Button, IconButton } from '../../ui/Button'
import { DownloadMenu } from './DownloadMenu'
import { TitleMenu } from './TitleMenu'
import type { ReportVersion } from './useReportBuilder'
import { VersionMenu } from './VersionMenu'

type ReportToolbarProps = {
  version: ReportVersion
  versions: ListedVersion<ReportVersion>[]
  /** What the report stands on, printed under it. */
  basis: string
  savedAs: SavedAs | null
  isUnsaved: boolean
  isSaving: boolean
  onOpenVersion: (version: ReportVersion) => void
  onRename: (title: string) => void
  onSave: () => void
  onShare: () => void
  onCopy: () => void
  onCopyLink: () => void
  canUndo: boolean
  isBusy: boolean
  onUndo: () => void
  onRemoveFilter: (index: number) => void
  onProblem: (message: string) => void
}

/** One row, in the order of an artifact in Claude: the name, the version, and at the end the files, sharing and saving. */
export function ReportToolbar({
  version,
  versions,
  basis,
  savedAs,
  isUnsaved,
  isSaving,
  onOpenVersion,
  onRename,
  onSave,
  onShare,
  onCopy,
  onCopyLink,
  canUndo,
  isBusy,
  onUndo,
  onRemoveFilter,
  onProblem,
}: ReportToolbarProps) {
  const isSomeoneElses = savedAs !== null && !savedAs.isMine
  const { title, kind, filters } = version.report.data
  const facts = [REPORT_KIND_LABELS[kind], showRange(version.numbers.range), savedAs ? sharingText({ ...savedAs, isAbandoned: false }) : 'לא נשמר עדיין']

  return (
    <header className="report-toolbar">
      <div className="report-toolbar__row">
        <div className="report-toolbar__start">
          <TitleMenu
            title={title}
            isSomeoneElses={isSomeoneElses}
            isSaved={savedAs !== null}
            isBusy={isBusy || isSaving}
            onRename={onRename}
            onCopy={onCopy}
            onCopyLink={onCopyLink}
          />
          <VersionMenu versions={versions} shown={version} isBusy={isBusy} onOpenVersion={onOpenVersion} />
        </div>
        <div className="report-toolbar__end">
          <IconButton label="ביטול השינוי האחרון" variant="ghost" disabled={!canUndo || isBusy} onClick={onUndo}>
            <Undo2 size={20} strokeWidth={1.75} aria-hidden="true" />
          </IconButton>
          <DownloadMenu version={version} basis={basis} onProblem={onProblem} />
          {isSomeoneElses ? (
            <Button icon={<Copy size={20} strokeWidth={1.75} aria-hidden="true" />} disabled={isBusy} loading={isSaving} loadingLabel="שומר…" onClick={onCopy}>
              יצירת עותק
            </Button>
          ) : (
            <>
              <Button variant="secondary" icon={<Share2 size={20} strokeWidth={1.75} aria-hidden="true" />} disabled={isBusy} onClick={onShare}>
                שיתוף
              </Button>
              <Button
                icon={<Save size={20} strokeWidth={1.75} aria-hidden="true" />}
                disabled={isBusy || !isUnsaved}
                loading={isSaving}
                loadingLabel="שומר…"
                onClick={onSave}
              >
                {isUnsaved ? 'שמירה' : 'נשמר'}
              </Button>
            </>
          )}
        </div>
      </div>
      <ul className="report-toolbar__facts" aria-label="מה הדוח כולל">
        {facts.map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
        {filters.map((filter, index) => (
          <li key={filterText(filter)} className="report-tag">
            {filterText(filter)}
            <button type="button" aria-label={`הסרת הסינון ${filterText(filter)}`} disabled={isBusy} onClick={() => onRemoveFilter(index)}>
              <X size={16} strokeWidth={2} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </header>
  )
}
