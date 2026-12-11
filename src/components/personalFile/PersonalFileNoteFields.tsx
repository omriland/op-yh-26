import { Bold } from 'lucide-react'
import type { Ref } from 'react'
import { checkboxLabels, type PersonalFileLabel } from '../../lib/personalFile'
import { Checkbox } from '../ui/Checkbox'
import { TextAreaField } from '../ui/TextAreaField'

type PersonalFileNoteFieldsProps = {
  body: string
  labelIds: readonly string[]
  labels: readonly PersonalFileLabel[]
  /** Ids already stored on the note. A retired label stays visible while editing. */
  keptLabelIds: readonly string[]
  fieldError?: string
  onBodyChange: (body: string) => void
  onLabelChecked: (id: string, checked: boolean) => void
  onBold: () => void
  fieldRef?: Ref<HTMLDivElement>
}

export function PersonalFileNoteFields({
  body,
  labelIds,
  labels,
  keptLabelIds,
  fieldError,
  onBodyChange,
  onLabelChecked,
  onBold,
  fieldRef,
}: PersonalFileNoteFieldsProps) {
  const topics = checkboxLabels(labels, keptLabelIds)

  return (
    <>
      {topics.length > 0 ? (
        <div className="personal-file-editor__topics" role="group" aria-label="נושאים">
          {topics.map((topic) => (
            <Checkbox
              key={topic.id}
              id={`personal-file-topic-${topic.id}`}
              label={topic.name_he}
              checked={labelIds.includes(topic.id)}
              onChange={(checked) => onLabelChecked(topic.id, checked)}
            />
          ))}
        </div>
      ) : null}
      <div className="personal-file-editor__toolbar">
        <button type="button" className="icon-btn" aria-label="הדגשה" onClick={onBold}>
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
          onChange={(event) => onBodyChange(event.target.value)}
        />
      </div>
    </>
  )
}
