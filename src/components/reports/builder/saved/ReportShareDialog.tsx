import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'lucide-react'
import { ReportError } from '../../../../lib/reportBuilder/reportError'
import { reportLink } from '../../../../lib/reportBuilder/reportLink'
import { readManagers } from '../../../../lib/reportBuilder/savedReports'
import type { Manager, Sharing } from '../../../../lib/reportBuilder/savedReports'
import type { SavedAs } from '../../../../lib/reportBuilder/savedState'
import { Button } from '../../../ui/Button'
import { Checkbox } from '../../../ui/Checkbox'
import { Dialog } from '../../../ui/Dialog'

const FAILED = 'רשימת המנהלים לא נטענה. סגרו ונסו שוב.'

type ReportShareDialogProps = {
  myId: string
  savedAs: SavedAs | null
  isSaving: boolean
  onShare: (sharing: Sharing) => void
  onNotice: (message: string) => void
  onProblem: (message: string) => void
  onClose: () => void
}

/** Saves the report and chooses who else sees it. */
export function ReportShareDialog({ myId, savedAs, isSaving, onShare, onNotice, onProblem, onClose }: ReportShareDialogProps) {
  const [managers, setManagers] = useState<Manager[] | null>(null)
  const [problem, setProblem] = useState('')
  const [withAll, setWithAll] = useState(savedAs?.sharing.withAll ?? false)
  const [chosen, setChosen] = useState<string[]>(savedAs?.sharing.managerIds ?? [])

  useEffect(() => {
    let isOpen = true
    readManagers().then(
      (found) => isOpen && setManagers(found.filter(({ id }) => id !== myId)),
      (error: unknown) => isOpen && setProblem(error instanceof ReportError ? error.message : FAILED),
    )
    return () => {
      isOpen = false
    }
  }, [myId])

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!managers || isSaving) return
    onShare({ withAll, managerIds: withAll ? [] : managers.map(({ id }) => id).filter((id) => chosen.includes(id)) })
  }
  async function copyLink(id: string) {
    try {
      await navigator.clipboard.writeText(reportLink(window.location.origin, id))
      onNotice('הקישור הועתק. הוא נפתח רק אצל מי שהדוח משותף איתו.')
    } catch {
      onProblem('הקישור לא הועתק.')
    }
  }

  return (
    <Dialog open title="שיתוף הדוח" onClose={onClose}>
      <form className="report-share" onSubmit={submit}>
        <p>מי שתבחרו יראה את הדוח אצלו, תמיד עם נתונים מעודכנים. לשנות אותו רק אתם יכולים, ואחרים יכולים ליצור עותק.</p>
        {problem ? <p role="alert">{problem}</p> : null}
        {!managers && !problem ? <p className="t-caption">טוען את רשימת המנהלים…</p> : null}
        {managers ? (
          <>
            <fieldset>
              <legend className="visually-hidden">עם מי לשתף</legend>
              <Checkbox id="report-share-all" label="כל המנהלים" checked={withAll} onChange={setWithAll} />
              {managers.map(({ id, name }) => (
                <Checkbox
                  key={id}
                  id={`report-share-${id}`}
                  label={name}
                  checked={withAll || chosen.includes(id)}
                  disabled={withAll}
                  onChange={(isChosen) => setChosen((all) => (isChosen ? [...all, id] : all.filter((other) => other !== id)))}
                />
              ))}
            </fieldset>
            <div className="report-share__actions">
              <Button type="submit" loading={isSaving} loadingLabel="שומר…">
                שמירה ושיתוף
              </Button>
              {savedAs ? (
                <Button variant="secondary" icon={<Link size={20} strokeWidth={1.75} aria-hidden="true" />} onClick={() => void copyLink(savedAs.id)}>
                  העתקת קישור
                </Button>
              ) : null}
            </div>
          </>
        ) : null}
      </form>
    </Dialog>
  )
}
