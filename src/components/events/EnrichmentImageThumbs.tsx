import { useEffect, useState } from 'react'
import { signEnrichmentImagePaths } from '../../lib/enrichmentImages'
import { EVENT_MEDIA_NETWORK } from '../../lib/eventMedia'
import { Dialog } from '../ui/Dialog'

const VIEWER_TITLE = 'תמונה מההעשרה'

function thumbnailAlt(index: number, total: number): string {
  return `תמונה ${index + 1} מתוך ${total}`
}

function useSignedUrls(paths: string[]): (string | null)[] {
  const pathsKey = paths.join('|')
  const [signed, setSigned] = useState<{ key: string; urls: (string | null)[] } | null>(null)

  useEffect(() => {
    let cancelled = false
    void signEnrichmentImagePaths(pathsKey ? pathsKey.split('|') : []).then((urls) => {
      if (!cancelled) setSigned({ key: pathsKey, urls })
    })
    return () => {
      cancelled = true
    }
  }, [pathsKey])

  return signed?.key === pathsKey ? signed.urls : []
}

export function EnrichmentImageThumbs({ paths }: { paths: string[] }) {
  const urls = useSignedUrls(paths)
  const [openIndex, setOpenIndex] = useState<number | null>(null)

  if (paths.length === 0) return null

  const openUrl = openIndex === null ? null : (urls[openIndex] ?? null)

  return (
    <>
      <ul className="enrichment-images">
        {paths.map((path, index) => (
          <li key={path}>
            <button type="button" className="enrichment-images__thumb" onClick={() => setOpenIndex(index)}>
              {urls[index] ? (
                <img src={urls[index] ?? undefined} alt={thumbnailAlt(index, paths.length)} />
              ) : (
                <span className="enrichment-images__thumb enrichment-images__thumb--missing" />
              )}
            </button>
          </li>
        ))}
      </ul>
      <Dialog open={openIndex !== null} title={VIEWER_TITLE} form={false} wide onClose={() => setOpenIndex(null)}>
        <div className="event-media__lightbox">
          {openUrl ? (
            <img
              src={openUrl}
              alt={thumbnailAlt(openIndex ?? 0, paths.length)}
              className="event-media__full"
            />
          ) : (
            <p className="t-body text-muted">{EVENT_MEDIA_NETWORK}</p>
          )}
        </div>
      </Dialog>
    </>
  )
}
