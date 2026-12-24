import { missingKmAlertMessage, missingKmListMessage } from '../../lib/missingKmAlert'
import { Button } from '../ui/Button'

type MissingKmNoteProps = {
  /** Null while the events are loading or could not be read. */
  count: number | null
  /** The list below shows only the counted events. */
  listOpen: boolean
  onToggle: () => void
}

function noteText(count: number | null, listOpen: boolean): string {
  if (count === null) return 'אירועים שחסר בהם ק״מ'
  return listOpen ? missingKmListMessage(count) : missingKmAlertMessage(count)
}

/** The red missing-ק״מ note on אירועים: into the counted events, and back to the full list. */
export function MissingKmNote({ count, listOpen, onToggle }: MissingKmNoteProps) {
  return (
    <div className="banner banner--alert missing-km-note">
      <p className="t-body" role="status">
        {noteText(count, listOpen)}
      </p>
      <Button variant="secondary" onClick={onToggle}>
        {listOpen ? 'חזרה לכל האירועים' : 'הצגת האירועים'}
      </Button>
    </div>
  )
}
