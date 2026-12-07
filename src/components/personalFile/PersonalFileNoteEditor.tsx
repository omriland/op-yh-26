import { useRef, useState } from 'react'
import { Bold } from 'lucide-react'
import {
  toggleLabelId,
  validateNoteBody,
  type PersonalFileLabel,
  type PersonalFileNote,
} from '../../lib/personalFile'
import { toggleBoldAtSelection } from '../../lib/personalFileText'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { TextAreaField } from '../ui/TextAreaField'

export type PersonalFileNoteEditorValue = {
  body: string
  labelIds: string[]
}

type PersonalFileNoteEditorProps = {
  open: boolean
  /** The note being edited, or null for a new note. */
  note: PersonalFileNote | null
  labels: readonly PersonalFileLabel[]
  onClose: () => void
  /** Rejects on failure; the editor then keeps the draft and shows the error. */
  onSave: (value: PersonalFileNoteEditorValue) => Promise<void>
}

export function PersonalFileNoteEditor(props: PersonalFileNoteEditorProps) {
  if (!props.open) return null
  return <PersonalFileNoteEditorDialog {...props} />
}

function PersonalFileNoteEditorDialog({
  note,
  labels,
  onClose,
  onSave,
}: PersonalFileNoteEditorProps) {
  const [body, setBody] = useState(note?.body ?? '')
  const [labelIds, setLabelIds] = useState<string[]>(note?.label_ids ?? [])
  const [fieldError, setFieldError] = useState<string | undefined>()
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const fieldRef = useRef<HTMLDivElement>(null)

  const applyBold = () => {
    const textarea = fieldRef.current?.querySelector('textarea')
    if (!textarea) return
    const result = toggleBoldAtSelection(body, textarea.selectionStart, textarea.selectionEnd)
    setBody(result.text)
    requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(result.start, result.end)
    })
  }

  const save = async () => {
    const problem = validateNoteBody(body)
    setFieldError(problem ?? undefined)
    if (problem) return
    setSaving(true)
    setSaveError(null)
    try {
      await onSave({ body, labelIds })
    } catch {
      setSaveError('השמירה נכשלה. ההערה נשארה כאן, נסו שוב.')
      setSaving(false)
    }
  }

  const activeLabels = labels.filter(
    (label) => label.active || labelIds.includes(label.id),
  )

  return (
    <Dialog
      open
      form
      title={note ? 'עריכת הערה' : 'הוספת הערה'}
      onClose={saving ? () => undefined : onClose}
      footer={
        <>
          <Button variant="secondary" disabled={saving} onClick={onClose}>
            ביטול
          </Button>
          <Button loading={saving} loadingLabel="שומר…" onClick={() => void save()}>
            שמירה
          </Button>
        </>
      }
    >
      <div className="personal-file-editor">
        <div className="personal-file-editor__toolbar">
          <button
            type="button"
            className="icon-btn"
            aria-label="הדגשה"
            onClick={applyBold}
          >
            <Bold size={20} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <div ref={fieldRef}>
        <TextAreaField
          label="הערה"
          required
          rows={7}
          value={body}
          error={fieldError}
          onChange={(event) => setBody(event.target.value)}
        />
        </div>
        {activeLabels.length > 0 ? (
          <div className="chips personal-file-editor__labels" role="group" aria-label="תגיות">
            {activeLabels.map((label) => (
              <button
                key={label.id}
                type="button"
                className="chip"
                aria-pressed={labelIds.includes(label.id)}
                onClick={() => setLabelIds((ids) => toggleLabelId(ids, label.id))}
              >
                {label.name_he}
              </button>
            ))}
          </div>
        ) : null}
        {saveError ? (
          <p className="t-body text-danger" role="alert">
            {saveError}
          </p>
        ) : null}
      </div>
    </Dialog>
  )
}
