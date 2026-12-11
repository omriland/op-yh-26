import { Pencil, Trash2 } from 'lucide-react'
import { formatDateTime } from '../../lib/format'
import {
  isNoteEdited,
  type PersonalFileLabel,
  type PersonalFileNote,
} from '../../lib/personalFile'
import { BoldText } from './BoldText'

type PersonalFileNoteCardProps = {
  note: PersonalFileNote
  labels: readonly PersonalFileLabel[]
  onEdit: (note: PersonalFileNote) => void
  onDelete: (note: PersonalFileNote) => void
}

function labelNamesOf(note: PersonalFileNote, labels: readonly PersonalFileLabel[]): string[] {
  return labels.filter((label) => note.label_ids.includes(label.id)).map((label) => label.name_he)
}

export function PersonalFileNoteCard({ note, labels, onEdit, onDelete }: PersonalFileNoteCardProps) {
  const labelNames = labelNamesOf(note, labels)
  return (
    <article className="card personal-file-note">
      <div className="personal-file-note__top">
        <div className="personal-file-note__meta">
          <span className="t-caption text-muted">
            נוצר ע"י {note.author_name ?? 'משתמש לא ידוע'}
          </span>
          <span className="t-caption text-muted mono">{formatDateTime(note.created_at)}</span>
          {isNoteEdited(note) ? <span className="t-caption text-muted">נערך</span> : null}
        </div>
        <div className="personal-file-note__actions">
          <button
            type="button"
            className="icon-btn"
            aria-label="עריכה"
            onClick={() => onEdit(note)}
          >
            <Pencil size={20} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="מחיקה"
            onClick={() => onDelete(note)}
          >
            <Trash2 size={20} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

      </div>
      {labelNames.length > 0 ? (
        <ul className="personal-file-note__labels" aria-label="נושאים">
          {labelNames.map((name) => (
            <li key={name} className="personal-file-note__label t-caption">
              {name}
            </li>
          ))}
        </ul>
      ) : null}
      <BoldText text={note.body} />
    </article>
  )
}
