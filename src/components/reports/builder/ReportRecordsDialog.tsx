import { useCallback, useEffect, useState } from 'react'
import { SOURCE_LABELS } from '../../../../supabase/functions/_shared/reportCatalog'
import type { ReportSource } from '../../../../supabase/functions/_shared/reportCatalog'
import { formatNumber } from '../../../lib/format'
import { columnLabel, recordValue } from '../../../lib/reportBuilder/pageData'
import type { RecordsRequest } from '../../../lib/reportBuilder/pageData'
import type { ChosenRecords } from '../../../lib/reportBuilder/pageParts'
import { readRecords } from '../../../lib/reportBuilder/reportApi'
import type { RecordsPage } from '../../../lib/reportBuilder/reportApi'
import { ReportError } from '../../../lib/reportBuilder/reportError'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'

const RECORD_COLUMNS: Record<ReportSource, string[]> = {
  events: ['date', 'time', 'type', 'road', 'lead', 'people', 'status'],
  shifts: ['date', 'time', 'kind', 'lead', 'people', 'events'],
  media: ['date', 'type', 'road', 'people', 'kind'],
}

type ReportRecordsDialogProps = {
  /** A number that was clicked, or the records themselves when the page already has them. */
  request: RecordsRequest | ChosenRecords
  onClose: () => void
  onOpenEvent: (eventId: string) => void
}

/** The records a number was counted from, fifty at a time, newest first. */
export function ReportRecordsDialog({ request, onClose, onOpenEvent }: ReportRecordsDialogProps) {
  const [found, setFound] = useState<RecordsPage | null>(null)
  const [problem, setProblem] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const { source, title } = request
  const columns = RECORD_COLUMNS[source]

  const readPage = useCallback(
    async (offset: number, isWanted: () => boolean) => {
      setIsLoading(true)
      setProblem('')
      try {
        const page = 'chosen' in request ? { total: request.chosen.length, records: request.chosen } : await readRecords(request, offset)
        if (isWanted()) setFound((shown) => ({ total: page.total, records: offset > 0 && shown ? [...shown.records, ...page.records] : page.records }))
      } catch (error) {
        if (isWanted()) setProblem(error instanceof ReportError ? error.message : 'הרשימה לא נטענה.')
      } finally {
        if (isWanted()) setIsLoading(false)
      }
    },
    [request],
  )
  useEffect(() => {
    let isOpen = true
    void readPage(0, () => isOpen)
    return () => {
      isOpen = false
    }
  }, [readPage])

  const shownCount = found?.records.length ?? 0
  return (
    <Dialog open wide title={title} onClose={onClose}>
      <div className="report-records" aria-busy={isLoading}>
        {found ? (
          <>
            {found.total === 1 ? null : (
              <p className="t-caption">
                {formatNumber(found.total)} {SOURCE_LABELS[source]}
              </p>
            )}
            <div className="report-records__scroll" hidden={found.total === 0}>
              <table>
                <thead>
                  <tr>
                    {columns.map((column) => (
                      <th key={column} scope="col">
                        {columnLabel(source, column)}
                      </th>
                    ))}
                    {source === 'shifts' ? null : (
                      <th>
                        <span className="visually-hidden">פתיחה</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {found.records.map((record) => (
                    <tr key={record.id}>
                      {columns.map((column) => (
                        <td key={column}>{recordValue(record, column) === '' ? '—' : recordValue(record, column)}</td>
                      ))}
                      {source === 'shifts' ? null : (
                        <td>
                          <button type="button" className="report-records__open" onClick={() => onOpenEvent(String(record.event_id))}>
                            לאירוע
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
        {problem ? <p role="alert">{problem}</p> : null}
        {isLoading && !found ? <p className="t-caption">טוען את הרשימה…</p> : null}
        {problem || (found && shownCount < found.total) ? (
          <Button variant="secondary" loading={isLoading} loadingLabel="טוען…" onClick={() => void readPage(shownCount, () => true)}>
            {problem ? 'ניסיון נוסף' : `עוד (${formatNumber(shownCount)} מתוך ${formatNumber(found?.total ?? 0)})`}
          </Button>
        ) : null}
      </div>
    </Dialog>
  )
}
