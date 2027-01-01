import { useEffect, useRef, useState } from 'react'
import { TextAreaField } from '../ui/TextAreaField'
import { createNoteSaver } from '../../lib/noteSaver'
import { FEEDBACK_BODY_MAX } from '../../lib/userFeedback'

const SAVE_PAUSE_MS = 800

const NOTE_HINT = {
  idle: 'נשמרת לבד. חשופה רק למנהלי מערכת.',
  saving: 'שומר…',
  saved: 'ההערה נשמרה. חשופה רק למנהלי מערכת.',
} as const

type BoardNoteFieldProps = {
  note: string | null
  /** Words that failed to save earlier, so they are not lost. */
  unsaved: string | undefined
  /** Saves the note; false when it failed. May finish after the field is gone. */
  onSave: (note: string) => Promise<boolean>
}

/** The internal note of one card. Saves after a pause in typing, on blur, and when it goes away. Mount one per card. */
export function BoardNoteField({ note, unsaved, onSave }: BoardNoteFieldProps) {
  const savedNote = note ?? ''
  const [text, setText] = useState(unsaved ?? savedNote)
  const [state, setState] = useState<keyof typeof NOTE_HINT>('idle')
  const onSaveRef = useRef(onSave)
  onSaveRef.current = onSave
  const [saver] = useState(() =>
    createNoteSaver({ saved: savedNote, text: unsaved ?? savedNote, save: (words) => onSaveRef.current(words) }),
  )

  async function flush() {
    if (!saver.isDirty()) return
    setState('saving')
    setState((await saver.flush()) ? 'saved' : 'idle')
  }

  // Another manager's note arrives with a refresh: show it, unless this viewer is writing.
  useEffect(() => {
    if (saver.accept(savedNote)) setText(savedNote)
  }, [saver, savedNote])

  useEffect(() => {
    const save = () => void saver.flush()
    window.addEventListener('pagehide', save)
    return () => {
      window.removeEventListener('pagehide', save)
      save()
    }
  }, [saver])

  useEffect(() => {
    const timer = window.setTimeout(() => void flush(), SAVE_PAUSE_MS)
    return () => window.clearTimeout(timer)
    // Only a change of the words starts a new pause.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])

  return (
    <TextAreaField
      label="הערה פנימית"
      hint={NOTE_HINT[state]}
      rows={3}
      maxLength={FEEDBACK_BODY_MAX}
      value={text}
      onChange={(event) => {
        setState('idle')
        setText(event.target.value)
        saver.write(event.target.value)
      }}
      onBlur={() => void flush()}
    />
  )
}
