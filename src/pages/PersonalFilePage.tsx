import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, FileText, Plus, UserRound } from 'lucide-react'
import {
  deletePersonalFileNote,
  fetchPersonalFileLabels,
  fetchPersonalFileNotes,
  fetchPersonalFileSubject,
  savePersonalFileNote,
  type PersonalFileLabel,
  type PersonalFileNote,
  type PersonalFileSubject,
} from '../lib/personalFile'
import { personalFileBackLink, type PersonalFileBackLink, type PersonalFileOrigin } from '../lib/personalFileBackLink'
import { isValidSubjectId } from '../lib/personalFilePath'
import { Avatar } from '../components/ui/Avatar'
import { AlertDialog } from '../components/ui/AlertDialog'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { EventListSkeleton } from '../components/ui/Skeleton'
import { useToast } from '../components/ui/Toast'
import { PersonalFileNoteCard } from '../components/personalFile/PersonalFileNoteCard'
import {
  PersonalFileNoteEditor,
  type PersonalFileNoteEditorValue,
} from '../components/personalFile/PersonalFileNoteEditor'

type PersonalFileData = {
  notes: PersonalFileNote[]
  labels: PersonalFileLabel[]
  subject: PersonalFileSubject | null
}

type PersonalFilePageProps = {
  subjectId: string
  isAdmin: boolean
  origin?: PersonalFileOrigin
  onBack: (view: PersonalFileBackLink['view']) => void
}

type EditorState = { open: boolean; note: PersonalFileNote | null }

function SubjectNotFound() {
  return (
    <EmptyState
      icon={<UserRound size={40} strokeWidth={1.75} aria-hidden="true" />}
      title="המתנדב לא נמצא"
    />
  )
}

export function PersonalFilePage({ subjectId, isAdmin, origin, onBack }: PersonalFilePageProps) {
  const { show } = useToast()
  const [data, setData] = useState<PersonalFileData | null>(null)
  const [failed, setFailed] = useState(false)
  const [editor, setEditor] = useState<EditorState>({ open: false, note: null })
  const [noteToDelete, setNoteToDelete] = useState<PersonalFileNote | null>(null)
  const [deleting, setDeleting] = useState(false)

  const hasLoadedRef = useRef(false)
  const subjectIdIsValid = isValidSubjectId(subjectId)

  const load = useCallback(async () => {
    if (!subjectIdIsValid) return
    setFailed(false)
    try {
      const [notes, labels, subject] = await Promise.all([
        fetchPersonalFileNotes(subjectId),
        fetchPersonalFileLabels(),
        fetchPersonalFileSubject(subjectId),
      ])
      hasLoadedRef.current = true
      setData({ notes, labels, subject })
    } catch {
      if (hasLoadedRef.current) show('רענון התיק נכשל', 'alert')
      else setFailed(true)
    }
  }, [subjectId, subjectIdIsValid, show])

  useEffect(() => {
    hasLoadedRef.current = false
    setData(null)
    void load()
  }, [load])

  const saveNote = async (value: PersonalFileNoteEditorValue) => {
    await savePersonalFileNote({
      noteId: editor.note?.id ?? null,
      subjectId,
      body: value.body,
      labelIds: value.labelIds,
    })
    setEditor({ open: false, note: null })
    show('ההערה נשמרה', 'done')
    await load()
  }

  const confirmDelete = async () => {
    if (!noteToDelete) return
    setDeleting(true)
    try {
      await deletePersonalFileNote(noteToDelete.id)
      show('ההערה נמחקה', 'done')
    } catch {
      show('המחיקה נכשלה', 'alert')
    }
    setDeleting(false)
    setNoteToDelete(null)
    await load()
  }

  if (!subjectIdIsValid) return <SubjectNotFound />

  if (failed) {
    return (
      <EmptyState
        icon={<FileText size={40} strokeWidth={1.75} aria-hidden="true" />}
        title="טעינת התיק נכשלה. בדקו את החיבור ונסו שוב."
        action={
          <Button variant="secondary" onClick={() => void load()}>
            רענון
          </Button>
        }
      />
    )
  }

  if (!data) return <EventListSkeleton />

  const { subject } = data
  if (!subject) return <SubjectNotFound />
  const backLink = personalFileBackLink(isAdmin, origin)

  return (
    <>
      <div className="personal-file-back-row">
        <Button
          variant="ghost"
          className="personal-file-back"
          icon={<ArrowRight size={20} strokeWidth={1.75} aria-hidden="true" />}
          onClick={() => onBack(backLink.view)}
        >
          {backLink.label}
        </Button>
      </div>
      <div className="page-head personal-file-head">
        <div className="personal-file-head__person">
          <Avatar name={subject.full_name} size="lg" />
          <div className="personal-file-head__name">
            <h1 className="t-title">{subject.full_name}</h1>
            <span className="t-section text-muted mono">{subject.callsign}</span>
          </div>
        </div>
        <Button
          icon={<Plus size={20} strokeWidth={1.75} aria-hidden="true" />}
          onClick={() => setEditor({ open: true, note: null })}
        >
          הוספת הערה
        </Button>
      </div>

      {data.notes.length === 0 ? (
        <EmptyState
          icon={<FileText size={40} strokeWidth={1.75} aria-hidden="true" />}
          title="אין עדיין הערות בתיק"
        />
      ) : (
        <div className="personal-file-notes">
          {data.notes.map((note) => (
            <PersonalFileNoteCard
              key={note.id}
              note={note}
              labels={data.labels}
              onEdit={(target) => setEditor({ open: true, note: target })}
              onDelete={setNoteToDelete}
            />
          ))}
        </div>
      )}

      <PersonalFileNoteEditor
        key={editor.note?.id ?? 'new'}
        open={editor.open}
        note={editor.note}
        labels={data.labels}
        onClose={() => setEditor({ open: false, note: null })}
        onSave={saveNote}
      />

      <AlertDialog
        open={noteToDelete !== null}
        status="danger"
        title="למחוק את ההערה?"
        busy={deleting}
        onClose={() => setNoteToDelete(null)}
        footer={
          <>
            <Button
              variant="destructive"
              loading={deleting}
              loadingLabel="מוחק…"
              onClick={() => void confirmDelete()}
            >
              מחיקה
            </Button>
            <Button variant="secondary" disabled={deleting} onClick={() => setNoteToDelete(null)}>
              ביטול
            </Button>
          </>
        }
      >
        <p className="t-body">המחיקה סופית ואי אפשר לבטל אותה.</p>
      </AlertDialog>
    </>
  )
}
