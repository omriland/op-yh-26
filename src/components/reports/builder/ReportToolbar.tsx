import { useState } from 'react'
import { Download, Undo2, X } from 'lucide-react'
import { filterText, showRange } from '../../../lib/reportBuilder/pageData'
import type { QueryData } from '../../../lib/reportBuilder/pageData'
import { REPORT_KIND_LABELS } from '../../../lib/reportBuilder/report'
import { readWholeList } from '../../../lib/reportBuilder/reportApi'
import { queryCsv } from '../../../lib/reportBuilder/reportCsv'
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

type ReportToolbarProps = {
  version: ReportVersion
  canUndo: boolean
  isBusy: boolean
  onUndo: () => void
  onRemoveFilter: (filter: string) => void
  onProblem: (message: string) => void
}

export function ReportToolbar({ version, canUndo, isBusy, onUndo, onRemoveFilter, onProblem }: ReportToolbarProps) {
  const [isChoosingTable, setIsChoosingTable] = useState(false)
  const { report, numbers } = version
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

  return (
    <header className="report-toolbar">
      <div className="report-toolbar__row">
        <h2 className="t-section">{title}</h2>
        <IconButton label="ביטול השינוי האחרון" variant="ghost" disabled={!canUndo || isBusy} onClick={onUndo}>
          <Undo2 size={20} strokeWidth={1.75} aria-hidden="true" />
        </IconButton>
        <Button variant="secondary" icon={<Download size={20} strokeWidth={1.75} aria-hidden="true" />} onClick={exportCsv}>
          CSV
        </Button>
      </div>
      <ul className="report-toolbar__tags" aria-label="מה הדוח כולל">
        <li className="report-tag report-tag--kind">{REPORT_KIND_LABELS[kind]}</li>
        <li className="report-tag">{showRange(numbers.range)}</li>
        {filters.map((filter) => (
          <li key={filterText(filter)} className="report-tag">
            {filterText(filter)}
            <button type="button" aria-label={`הסרת הסינון ${filterText(filter)}`} disabled={isBusy} onClick={() => onRemoveFilter(filterText(filter))}>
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
