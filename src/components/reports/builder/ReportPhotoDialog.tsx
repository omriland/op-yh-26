import { useEffect, useState } from 'react'
import { recordValue } from '../../../lib/reportBuilder/pageData'
import type { ChosenRecords } from '../../../lib/reportBuilder/pageParts'
import { readFullMedia } from '../../../lib/reportBuilder/reportMedia'
import type { OpenedMedia } from '../../../lib/reportBuilder/reportMedia'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'

const DETAILS = ['date', 'type', 'road', 'district', 'people', 'taken_when']

type ReportPhotoDialogProps = {
  opened: ChosenRecords
  onClose: () => void
  onOpenEvent: (eventId: string) => void
}

/** A photo or a video that was clicked in a report's gallery, in its full size. */
export function ReportPhotoDialog({ opened, onClose, onOpenEvent }: ReportPhotoDialogProps) {
  const [record] = opened.chosen
  const [media, setMedia] = useState<OpenedMedia | null>(null)
  const [isRead, setIsRead] = useState(false)
  const kindName = recordValue(record, 'kind')

  useEffect(() => {
    let isOpen = true
    setMedia(null)
    setIsRead(false)
    readFullMedia(record.id)
      .catch(() => null)
      .then((found) => {
        if (!isOpen) return
        setMedia(found)
        setIsRead(true)
      })
    return () => {
      isOpen = false
    }
  }, [record.id])

  const details = DETAILS.map((column) => recordValue(record, column)).filter((value) => value !== '')
  return (
    <Dialog
      open
      wide
      title={opened.title || String(kindName)}
      onClose={onClose}
      footer={
        <Button variant="secondary" onClick={() => onOpenEvent(String(record.event_id))}>
          לאירוע
        </Button>
      }
    >
      <div className="report-photo ph-no-capture" aria-busy={!isRead}>
        {media?.isVideo ? <video src={media.url} controls playsInline preload="metadata" aria-label={media.caption ?? 'סרטון'} /> : null}
        {media && !media.isVideo ? <img src={media.url} alt={media.caption ?? details.join(', ')} /> : null}
        {isRead ? null : <p className="t-caption">טוען…</p>}
        {isRead && !media ? <p role="alert">הקובץ לא נפתח. אפשר לנסות דרך האירוע.</p> : null}
        {media?.caption ? <p>{media.caption}</p> : null}
        <p className="t-caption">{details.join(', ')}</p>
      </div>
    </Dialog>
  )
}
