import { reopenWindowOpen, shiftReopenLine } from '../../lib/shiftReopen'

/** Tells everyone who sees the shift that it is open for documentation again, and until when. */
export function ShiftReopenNotice({ reopenedUntil }: { reopenedUntil: string | null }) {
  if (!reopenedUntil || !reopenWindowOpen(reopenedUntil, new Date())) return null
  return (
    <p className="banner banner--info t-body" role="status">
      {shiftReopenLine(reopenedUntil)}
    </p>
  )
}
