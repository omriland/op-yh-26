import { useCallback, useEffect, useRef, useState } from 'react'
import { Star } from 'lucide-react'
import {
  ENRICHMENT_GOLD_ERROR,
  ENRICHMENTS_EMPTY,
  ENRICHMENTS_LABEL,
  ENRICHMENTS_LOADING,
  ENRICHMENTS_LOAD_ERROR,
  ENRICHMENTS_RETRY_LABEL,
  applyPendingGold,
  enrichmentAuthorLabel,
  enrichmentsHeading,
  formatEnrichmentTimestamp,
  goldToggleLabel,
  listEventEnrichments,
  setEnrichmentGold,
  setEventEnrichmentGold,
  type EventEnrichment,
} from '../../lib/eventEnrichments'
import { Button, IconButton } from '../ui/Button'
import { EnrichmentComposer } from './EnrichmentComposer'
import { EnrichmentImageThumbs } from './EnrichmentImageThumbs'
import { useToast } from '../ui/Toast'

type LoadState = 'loading' | 'error' | 'ready'

type EventEnrichmentsProps = {
  eventId: string
  /** Look for new העשרות this often while the page is visible. Omit to load once. */
  refreshEveryMs?: number
  /**
   * Whether the event has an העשרה, or one is being written. `false` comes only
   * after the server answered that there is none.
   */
  onContentChange?: (hasContent: boolean) => void
}

/** העשרות: plain-text comments on an event, any time, with an optional gold star. */
export function EventEnrichments({ eventId, refreshEveryMs, onContentChange }: EventEnrichmentsProps) {
  const { show } = useToast()
  const [items, setItems] = useState<EventEnrichment[]>([])
  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [reloadKey, setReloadKey] = useState(0)
  const [hasDraft, setHasDraft] = useState(false)
  const [busyGoldIds, setBusyGoldIds] = useState<ReadonlySet<string>>(new Set())
  const pendingGoldRef = useRef(new Map<string, boolean>())

  useEffect(() => {
    let cancelled = false
    void listEventEnrichments(eventId).then((rows) => {
      if (cancelled) return
      if (rows) setItems(applyPendingGold(rows, pendingGoldRef.current))
      // A failed background refresh keeps the list that is already on screen.
      setLoadState((current) => (rows || current === 'ready' ? 'ready' : 'error'))
    })
    return () => {
      cancelled = true
    }
  }, [eventId, reloadKey])

  useEffect(() => {
    if (!refreshEveryMs) return
    function refreshIfVisible() {
      if (document.visibilityState === 'visible') setReloadKey((key) => key + 1)
    }
    const timer = window.setInterval(refreshIfVisible, refreshEveryMs)
    document.addEventListener('visibilitychange', refreshIfVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshIfVisible)
    }
  }, [refreshEveryMs])

  const hasContent = items.length > 0 || hasDraft
  const contentIsKnown = hasContent || loadState === 'ready'
  useEffect(() => {
    if (contentIsKnown) onContentChange?.(hasContent)
  }, [contentIsKnown, hasContent, onContentChange])

  const reload = useCallback(() => {
    setLoadState('loading')
    setReloadKey((key) => key + 1)
  }, [])

  function markGoldBusy(id: string, busy: boolean) {
    setBusyGoldIds((current) => {
      const next = new Set(current)
      if (busy) next.add(id)
      else next.delete(id)
      return next
    })
  }

  async function toggleGold(item: EventEnrichment) {
    if (busyGoldIds.has(item.id)) return
    const next = !item.is_gold
    markGoldBusy(item.id, true)
    pendingGoldRef.current.set(item.id, next)
    setItems((current) => setEnrichmentGold(current, item.id, next))
    const saved = await setEventEnrichmentGold(item.id, next)
    pendingGoldRef.current.delete(item.id)
    markGoldBusy(item.id, false)
    if (!saved) {
      setItems((current) => setEnrichmentGold(current, item.id, item.is_gold))
      show(ENRICHMENT_GOLD_ERROR, 'alert')
      return
    }
    reload()
  }

  const countIsKnown = loadState === 'ready' || items.length > 0

  return (
    <section className="stack-4 enrichments" aria-labelledby="enrichments-heading">
      <h2 id="enrichments-heading" className="t-section">
        {countIsKnown ? enrichmentsHeading(items.length) : ENRICHMENTS_LABEL}
      </h2>

      {loadState === 'loading' && items.length === 0 ? (
        <p className="card t-body text-secondary" role="status">
          {ENRICHMENTS_LOADING}
        </p>
      ) : null}

      {loadState === 'error' ? (
        <div className="card stack-3" role="alert">
          <p className="t-body">{ENRICHMENTS_LOAD_ERROR}</p>
          <Button variant="secondary" onClick={reload}>
            {ENRICHMENTS_RETRY_LABEL}
          </Button>
        </div>
      ) : null}

      {loadState === 'ready' && items.length === 0 ? (
        <p className="enrichments__empty t-body text-secondary">{ENRICHMENTS_EMPTY}</p>
      ) : null}

      {items.length > 0 ? (
        <ul className="enrichments__list">
          {items.map((item) => (
            <li key={item.id} className="enrichment" data-gold={item.is_gold ? 'true' : undefined}>
              <div className="enrichment__head">
                <p className="enrichment__meta">
                  <span className="enrichment__author t-body-strong">
                    {enrichmentAuthorLabel(item)}
                  </span>
                  <span className="enrichment__time t-caption mono">
                    {formatEnrichmentTimestamp(item.created_at)}
                  </span>
                </p>
                <IconButton
                  label={goldToggleLabel(item.is_gold)}
                  disabled={busyGoldIds.has(item.id)}
                  className="enrichment__star"
                  onClick={() => void toggleGold(item)}
                >
                  <Star
                    size={20}
                    aria-hidden="true"
                    fill={item.is_gold ? 'currentColor' : 'none'}
                  />
                </IconButton>
              </div>
              {item.body.trim() !== '' ? (
                <p className="enrichment__body t-body" dir="auto">
                  {item.body}
                </p>
              ) : null}
              <EnrichmentImageThumbs paths={item.image_paths} />
            </li>
          ))}
        </ul>
      ) : null}

      <EnrichmentComposer key={eventId} eventId={eventId} onDraftChange={setHasDraft} onAdded={reload} />
    </section>
  )
}
