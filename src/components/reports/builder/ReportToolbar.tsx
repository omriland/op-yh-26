import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Copy, Download, Save, Share2, Undo2, X } from 'lucide-react'
import { filterText, showDay, showRange, withMissing } from '../../../lib/reportBuilder/pageData'
import type { QueryData } from '../../../lib/reportBuilder/pageData'
import { REPORT_KIND_LABELS } from '../../../lib/reportBuilder/report'
import { readWholeList } from '../../../lib/reportBuilder/reportApi'
import { queryCsv } from '../../../lib/reportBuilder/reportCsv'
import { ReportError } from '../../../lib/reportBuilder/reportError'
import { printReport } from '../../../lib/reportBuilder/reportPrint'
import { sharingText } from '../../../lib/reportBuilder/savedState'
import type { SavedAs } from '../../../lib/reportBuilder/savedState'
import { israelToday } from '../../../lib/availability'
import { formatNumber } from '../../../lib/format'
import { downloadCsv } from '../../../lib/reports/csv'
import { Button, IconButton } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import type { ReportVersion } from './useReportBuilder'

const NOT_IN_A_FILE_NAME = /[\\/:*?"<>|]/g
/** How many rows the file will hold. A list is read whole, and a group is saved as it is shown. */
function rowCount(data: QueryData): number {
  if (data.kind === 'total') return 1
  return data.kind === 'list' ? data.total : data.rows.length
}

const MAX_TITLE_CHARS = 70
type TitleFieldProps = { title: string; isFixed: boolean; onRename: (title: string) => void }
/** The name of the report. Written on Enter or on leaving the field, and Escape brings the old one back. */
function TitleField({ title, isFixed, onRename }: TitleFieldProps) {
  const [written, setWritten] = useState(title)
  useEffect(() => setWritten(title), [title])

  function commit() {
    const next = written.trim()
    if (next && next !== title) onRename(next)
    else setWritten(title)
  }
  function onKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') event.currentTarget.blur()
    if (event.key === 'Escape') setWritten(title)
  }
  return (
    <input
      className="report-toolbar__title t-section"
      aria-label="שם הדוח"
      maxLength={MAX_TITLE_CHARS}
      readOnly={isFixed}
      value={written}
      onChange={(event) => setWritten(event.target.value)}
      onBlur={commit}
      onKeyDown={onKey}
    />
  )
}

type ReportToolbarProps = {
  version: ReportVersion
  /** What the report stands on, printed under it. */
  basis: string
  savedAs: SavedAs | null
  isUnsaved: boolean
  isSaving: boolean
  onRename: (title: string) => void
  onSave: () => void
  onShare: () => void
  onCopy: () => void
  canUndo: boolean
  isBusy: boolean
  onUndo: () => void
  onRemoveFilter: (index: number) => void
  onProblem: (message: string) => void
}

export function ReportToolbar({
  version,
  basis,
  savedAs,
  isUnsaved,
  isSaving,
  onRename,
  onSave,
  onShare,
  onCopy,
  canUndo,
  isBusy,
  onUndo,
  onRemoveFilter,
  onProblem,
}: ReportToolbarProps) {
  const [isChoosingTable, setIsChoosingTable] = useState(false)
  const [isPrinting, setIsPrinting] = useState(false)
  const removePrinted = useRef<(() => void) | null>(null)
  const isSomeoneElses = savedAs !== null && !savedAs.isMine
  const { report, numbers, parts } = version
  const { title, kind, filters } = report.data

  async function saveTable(id: string) {
    setIsChoosingTable(false)
    const query = numbers.queries.find((candidate) => candidate.id === id)
    const shown = numbers.data[id]
    if (!query || !shown) return
    try {
      const isCut = shown.kind === 'list' && shown.total > shown.rows.length
      const whole = isCut && query.rows ? await readWholeList(query, query.rows) : shown
      const name = numbers.queries.length > 1 ? `${title}, ${query.label}` : title
      downloadCsv(`${name.replace(NOT_IN_A_FILE_NAME, ' ')}.csv`, queryCsv(whole))
    } catch {
      onProblem('הקובץ לא נשמר. נסו שוב.')
    }
  }
  function exportCsv() {
    if (numbers.queries.length === 1) void saveTable(numbers.queries[0].id)
    else setIsChoosingTable(true)
  }

  // The printed copy stays until the report changes or closes: the print window may still be reading it.
  const { page, missing } = report
  useEffect(
    () => () => {
      removePrinted.current?.()
      removePrinted.current = null
    },
    [version],
  )
  const isShown = useRef(true)
  useEffect(() => {
    isShown.current = true
    return () => {
      isShown.current = false
    }
  }, [])
  async function exportPdf() {
    removePrinted.current?.()
    removePrinted.current = null
    setIsPrinting(true)
    try {
      const scope = [showRange(numbers.range), ...filters.map(filterText)].join(', ')
      const lines = [scope, basis, `הופק ב-${showDay(israelToday())}`].filter(Boolean)
      const remove = await printReport({
        page,
        data: withMissing(numbers.data, missing),
        parts,
        notes: { title: title.replace(NOT_IN_A_FILE_NAME, ' '), lines },
      })
      if (isShown.current) removePrinted.current = remove
      else remove()
    } catch (error) {
      onProblem(error instanceof ReportError ? error.message : 'ה-PDF לא נוצר. נסו שוב.')
    } finally {
      setIsPrinting(false)
    }
  }

  return (
    <header className="report-toolbar">
      <div className="report-toolbar__row">
        <TitleField title={title} isFixed={isSomeoneElses || isBusy} onRename={onRename} />
        <IconButton label="ביטול השינוי האחרון" variant="ghost" disabled={!canUndo || isBusy} onClick={onUndo}>
          <Undo2 size={20} strokeWidth={1.75} aria-hidden="true" />
        </IconButton>
        <Button variant="secondary" icon={<Download size={20} strokeWidth={1.75} aria-hidden="true" />} onClick={exportCsv}>
          CSV
        </Button>
        {kind === 'flexible' ? (
          <Button
            variant="secondary"
            icon={<Download size={20} strokeWidth={1.75} aria-hidden="true" />}
            loading={isPrinting}
            loadingLabel="PDF"
            onClick={() => void exportPdf()}
          >
            PDF
          </Button>
        ) : null}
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
      <ul className="report-toolbar__tags" aria-label="מה הדוח כולל">
        <li className="report-tag report-tag--kind">{REPORT_KIND_LABELS[kind]}</li>
        <li className="report-tag">{showRange(numbers.range)}</li>
        {savedAs ? <li className="report-tag">{sharingText({ ...savedAs, isAbandoned: false })}</li> : null}
        {filters.map((filter, index) => (
          <li key={filterText(filter)} className="report-tag">
            {filterText(filter)}
            <button type="button" aria-label={`הסרת הסינון ${filterText(filter)}`} disabled={isBusy} onClick={() => onRemoveFilter(index)}>
              <X size={16} strokeWidth={2} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <Dialog open={isChoosingTable} title="איזו טבלה להוריד?" onClose={() => setIsChoosingTable(false)}>
        <ul className="report-tables">
          {numbers.queries.map(({ id, label }) => (
            <li key={id}>
              <Button variant="secondary" block onClick={() => void saveTable(id)}>
                {label}, {rowCount(numbers.data[id]) === 1 ? 'שורה אחת' : `${formatNumber(rowCount(numbers.data[id]))} שורות`}
              </Button>
            </li>
          ))}
        </ul>
      </Dialog>
    </header>
  )
}
