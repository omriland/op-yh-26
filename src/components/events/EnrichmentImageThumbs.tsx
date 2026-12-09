import { useEffect, useState } from 'react'
import { SIGNED_URL_REFRESH_MS, signEnrichmentImagePaths } from '../../lib/enrichmentImages'
import { EVENT_MEDIA_NETWORK } from '../../lib/eventMedia'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'

const VIEWER_TITLE = 'תמונה מההעשרה'
const VIEWER_LOADING = 'טוען…'
const VIEWER_RETRY = 'נסו שוב'

function thumbnailAlt(index: number, total: number): string {
  return `תמונה ${index + 1} מתוך ${total}`
}

type SignedUrls = { urls: (string | null)[]; status: 'loading' | 'ready' | 'failed'; retry: () => void }

function useSignedUrls(paths: string[]): SignedUrls {
  const pathsKey = paths.join('|')
  const [signed, setSigned] = useState<{ key: string; urls: (string | null)[] } | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    void signEnrichmentImagePaths(pathsKey ? pathsKey.split('|') : []).then((urls) => {
      if (!cancelled) setSigned({ key: pathsKey, urls })
    })
    const refreshTimer = window.setTimeout(() => setAttempt((count) => count + 1), SIGNED_URL_REFRESH_MS)
    return () => {
      cancelled = true
      window.clearTimeout(refreshTimer)
    }
  }, [pathsKey, attempt])

  const retry = () => setAttempt((count) => count + 1)
  if (signed?.key !== pathsKey) return { urls: [], status: 'loading', retry }
  const failed = signed.urls.length > 0 && signed.urls.every((url) => url === null)
  return { urls: signed.urls, status: failed ? 'failed' : 'ready', retry }
}

export function EnrichmentImageThumbs({ paths }: { paths: string[] }) {
  const { urls, status, retry } = useSignedUrls(paths)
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
                <span aria-hidden="true" />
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
          ) : status === 'loading' ? (
            <p className="t-body text-muted">{VIEWER_LOADING}</p>
          ) : (
            <>
              <p className="t-body text-muted">{EVENT_MEDIA_NETWORK}</p>
              <Button variant="secondary" onClick={retry}>
                {VIEWER_RETRY}
              </Button>
            </>
          )}
        </div>
      </Dialog>
    </>
  )
}
