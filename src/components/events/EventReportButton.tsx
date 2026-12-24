import { useState } from 'react'
import { FileDown } from 'lucide-react'
import { useAuth } from '../../lib/auth'
import {
  downloadEventReport,
  EVENT_REPORT_FAILED,
  EVENT_REPORT_REPLACED_LETTERS,
} from '../../lib/eventReport/eventReportDownload'
import { canExportEventReport } from '../../lib/eventReport/eventReportModel'
import { Button } from '../ui/Button'
import { useToast } from '../ui/Toast'

type EventReportButtonProps = {
  eventId: string
  /** Edits on the open form that are not saved yet. The report holds saved data only. */
  hasUnsavedChanges?: boolean
}

export function EventReportButton({ eventId, hasUnsavedChanges = false }: EventReportButtonProps) {
  const { profile, roles } = useAuth()
  const { show } = useToast()
  const [preparing, setPreparing] = useState(false)
  if (!canExportEventReport(roles)) return null

  async function download() {
    setPreparing(true)
    try {
      const { replacedLetters } = await downloadEventReport(eventId, profile?.full_name ?? '')
      show(hasUnsavedChanges ? 'הדוח הורד ללא השינויים שלא נשמרו' : 'הדוח הורד', 'done')
      if (replacedLetters) show(EVENT_REPORT_REPLACED_LETTERS, 'alert')
    } catch {
      show(EVENT_REPORT_FAILED, 'alert')
    } finally {
      setPreparing(false)
    }
  }

  return (
    <Button
      variant="secondary"
      icon={<FileDown size={20} strokeWidth={1.75} aria-hidden="true" />}
      loading={preparing}
      loadingLabel="מפיק דוח…"
      onClick={() => void download()}
    >
      הורדת דוח
    </Button>
  )
}
