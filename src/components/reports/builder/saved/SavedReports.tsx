import { useCallback, useEffect, useState } from 'react'
import { BarChart3, Table2, Trash2 } from 'lucide-react'
import { formatDate } from '../../../../lib/format'
import { REPORT_KIND_LABELS } from '../../../../lib/reportBuilder/report'
import { ReportError } from '../../../../lib/reportBuilder/reportError'
import { deleteSavedReport, readSavedReports } from '../../../../lib/reportBuilder/savedReports'
import type { SavedReport } from '../../../../lib/reportBuilder/savedReports'
import { sharingText } from '../../../../lib/reportBuilder/savedState'
import { AlertDialog } from '../../../ui/AlertDialog'
import { Button, IconButton } from '../../../ui/Button'

const FAILED = 'הדוחות השמורים לא נטענו.'

type SavedCardProps = { report: SavedReport; onOpen: () => void; onDelete: () => void }
function SavedCard({ report, onOpen, onDelete }: SavedCardProps) {
  const Icon = report.kind === 'table' ? Table2 : BarChart3
  return (
    <li className="saved-report">
      <button type="button" className="saved-report__open" onClick={onOpen}>
        <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
        <span>
          <span className="t-body-strong">{report.title}</span>
          <span className="t-caption">
            {REPORT_KIND_LABELS[report.kind]}, {sharingText(report)}
          </span>
          <span className="t-caption">עודכן ב-{formatDate(report.updatedAt)}</span>
        </span>
      </button>
      {report.isMine || report.isAbandoned ? (
        <IconButton label={`מחיקת הדוח ${report.title}`} variant="ghost" onClick={onDelete}>
          <Trash2 size={20} strokeWidth={1.75} aria-hidden="true" />
        </IconButton>
      ) : null}
    </li>
  )
}

type DeleteDialogProps = { report: SavedReport; onClose: () => void; onDeleted: () => void; onProblem: (message: string) => void }
function DeleteDialog({ report, onClose, onDeleted, onProblem }: DeleteDialogProps) {
  const [isDeleting, setIsDeleting] = useState(false)
  const isShared = !report.isMine || report.sharing.withAll || report.sharing.managerIds.length > 0

  async function confirmDelete() {
    setIsDeleting(true)
    try {
      await deleteSavedReport(report.id)
      onDeleted()
    } catch (error) {
      onProblem(error instanceof ReportError ? error.message : 'הדוח לא נמחק. נסו שוב.')
      onClose()
    }
  }
  return (
    <AlertDialog
      open
      status="danger"
      title="מחיקת הדוח"
      busy={isDeleting}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" disabled={isDeleting} onClick={onClose}>
            ביטול
          </Button>
          <Button variant="destructive" loading={isDeleting} loadingLabel="מוחק…" onClick={() => void confirmDelete()}>
            מחיקה
          </Button>
        </>
      }
    >
      <p>
        הדוח „{report.title}” יימחק ואי אפשר יהיה לשחזר אותו.{isShared ? ' הוא ייעלם גם אצל כל מי שהוא משותף איתו.' : ''}
      </p>
    </AlertDialog>
  )
}

type SavedReportsProps = { myId: string; onOpen: (id: string) => void; onProblem: (message: string) => void }

/** The manager's reports and those shared with them, above the fixed ones. Nothing is shown until there are any. */
export function SavedReports({ myId, onOpen, onProblem }: SavedReportsProps) {
  const [reports, setReports] = useState<SavedReport[]>([])
  const [problem, setProblem] = useState('')
  const [deleting, setDeleting] = useState<SavedReport | null>(null)

  const load = useCallback(
    async (isWanted: () => boolean = () => true) => {
      try {
        const found = await readSavedReports(myId)
        if (!isWanted()) return
        setReports(found)
        setProblem('')
      } catch (error) {
        if (isWanted()) setProblem(error instanceof ReportError ? error.message : FAILED)
      }
    },
    [myId],
  )
  useEffect(() => {
    let isShown = true
    void load(() => isShown)
    return () => {
      isShown = false
    }
  }, [load])

  const sections = [
    { title: 'הדוחות שלי', cards: reports.filter(({ isMine }) => isMine) },
    { title: 'שותפו איתי', cards: reports.filter(({ isMine }) => !isMine) },
  ].filter(({ cards }) => cards.length > 0)

  return (
    <>
      {problem ? (
        <div className="saved-reports__problem">
          <p role="alert">{problem}</p>
          <Button variant="secondary" onClick={() => void load()}>
            ניסיון נוסף
          </Button>
        </div>
      ) : null}
      {sections.map(({ title, cards }) => (
        <section key={title} className="saved-reports" aria-label={title}>
          <h2 className="t-title">{title}</h2>
          <ul>
            {cards.map((report) => (
              <SavedCard key={report.id} report={report} onOpen={() => onOpen(report.id)} onDelete={() => setDeleting(report)} />
            ))}
          </ul>
        </section>
      ))}
      {deleting ? (
        <DeleteDialog
          report={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setReports((all) => all.filter(({ id }) => id !== deleting.id))
            setDeleting(null)
          }}
          onProblem={onProblem}
        />
      ) : null}
    </>
  )
}
