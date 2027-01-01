import { useEffect, useRef, useState } from 'react'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { Skeleton } from '../ui/Skeleton'
import { TextAreaField } from '../ui/TextAreaField'
import { FEEDBACK_SMS_MAX, feedbackSmsTextError, type FeedbackSmsDraft } from '../../lib/userFeedback'

type TreatedSmsDialogProps = {
  authorName: string | null
  /** Writes the draft. Called once, when the dialog mounts. */
  loadDraft: () => Promise<FeedbackSmsDraft>
  onCancel: () => void
  /** `smsText` is the approved text, or null to mark טופל without an SMS. */
  onConfirm: (smsText: string | null) => void
}

const SOURCE_HINT = {
  ai: 'הנוסח נכתב ב-AI לפי המשוב. כדאי לקרוא לפני השליחה.',
  template: 'לא הצלחנו לתמצת את המשוב, ולכן זה הנוסח הרגיל. אפשר לערוך אותו.',
  edited: 'זה הנוסח האחרון שאישרתם.',
} as const

/** Asks about the SMS before a card becomes טופל: the manager reads the text, edits it, and sends. */
export function TreatedSmsDialog({ authorName, loadDraft, onCancel, onConfirm }: TreatedSmsDialogProps) {
  const [draft, setDraft] = useState<FeedbackSmsDraft | null>(null)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | undefined>()
  const loadDraftRef = useRef(loadDraft)
  const recipient = authorName ?? 'השולח'

  useEffect(() => {
    let active = true
    void loadDraftRef.current().then((loaded) => {
      if (!active) return
      setDraft(loaded)
      if (loaded.hasPhone) setText(loaded.message)
    })
    return () => {
      active = false
    }
  }, [])

  function send() {
    const problem = feedbackSmsTextError(text)
    setError(problem)
    if (!problem) onConfirm(text.trim())
  }

  const noPhone = draft?.hasPhone === false
  return (
    <Dialog
      open
      form
      title="לסמן כטופל?"
      onClose={onCancel}
      footer={
        noPhone ? (
          <>
            <Button variant="secondary" onClick={onCancel}>
              ביטול
            </Button>
            <Button onClick={() => onConfirm(null)}>סימון כטופל</Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={() => onConfirm(null)}>
              סימון בלי SMS
            </Button>
            <Button disabled={!draft} onClick={send}>
              שליחת SMS וסימון
            </Button>
          </>
        )
      }
    >
      {noPhone ? (
        <p className="t-body">אין ל{recipient} מספר נייד תקין, ולכן לא יישלח SMS.</p>
      ) : (
        <div className="stack-4 treated-sms">
          <p className="t-body">ההודעה שתישלח ל{recipient}:</p>
          {draft ? (
            <TextAreaField
              label="נוסח ה-SMS"
              rows={5}
              value={text}
              error={error}
              hint={`${SOURCE_HINT[draft.hasPhone ? draft.source : 'template']} ${text.trim().length} מתוך ${FEEDBACK_SMS_MAX} תווים.`}
              onChange={(event) => {
                setError(undefined)
                setText(event.target.value)
              }}
            />
          ) : (
            <div className="stack-2" role="status">
              <p className="t-label text-secondary">מנסח את ההודעה…</p>
              <Skeleton height={136} />
            </div>
          )}
        </div>
      )}
    </Dialog>
  )
}
