import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Download, FileText, Table2 } from 'lucide-react'
import { israelToday } from '../../../lib/availability'
import { formatNumber } from '../../../lib/format'
import { filterText, showDay, showRange, withMissing } from '../../../lib/reportBuilder/pageData'
import type { QueryData } from '../../../lib/reportBuilder/pageData'
import { readWholeList } from '../../../lib/reportBuilder/reportApi'
import { queryCsv } from '../../../lib/reportBuilder/reportCsv'
import { ReportError } from '../../../lib/reportBuilder/reportError'
import { printReport } from '../../../lib/reportBuilder/reportPrint'
import { downloadCsv } from '../../../lib/reports/csv'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import { OverflowMenu } from '../../ui/OverflowMenu'
import type { ReportVersion } from './useReportBuilder'

const NOT_IN_A_FILE_NAME = /[\\/:*?"<>|]/g
/** How many rows the file will hold. A list is read whole, and a group is saved as it is shown. */
function rowCount(data: QueryData): number {
  if (data.kind === 'total') return 1
  return data.kind === 'list' ? data.total : data.rows.length
}

type DownloadMenuProps = {
  version: ReportVersion
  /** What the report stands on, printed under it. */
  basis: string
  onProblem: (message: string) => void
}

/** The report as a file: PDF as it looks, or CSV with one of its tables. */
export function DownloadMenu({ version, basis, onProblem }: DownloadMenuProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [isChoosingTable, setIsChoosingTable] = useState(false)
  const [isPrinting, setIsPrinting] = useState(false)
  const removePrinted = useRef<(() => void) | null>(null)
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
    <>
      <OverflowMenu
        open={isOpen}
        onOpenChange={setIsOpen}
        label="הורדה"
        disabled={isPrinting}
        triggerClassName="btn btn--secondary report-toolbar__download"
        width={260}
        trigger={
          <>
            {isPrinting ? <span className="btn__spinner" aria-hidden="true" /> : <Download size={20} strokeWidth={1.75} aria-hidden="true" />}
            הורדה
            <ChevronDown size={16} strokeWidth={2} aria-hidden="true" />
          </>
        }
        items={[
          ...(kind === 'flexible'
            ? [{ label: 'PDF', hint: 'הדוח כמו שהוא נראה, להדפסה או לשליחה', icon: <FileText size={18} strokeWidth={1.75} aria-hidden="true" />, onSelect: () => void exportPdf() }]
            : []),
          { label: 'CSV', hint: 'הנתונים בטבלה, לפתיחה באקסל', icon: <Table2 size={18} strokeWidth={1.75} aria-hidden="true" />, onSelect: exportCsv },
        ]}
      />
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
    </>
  )
}
