import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react'
import { ImagePlus, X } from 'lucide-react'
import {
  ENRICHMENT_ADD_ERROR,
  ENRICHMENT_IMAGES_CAP_ERROR,
  ENRICHMENT_IMAGES_MAX,
  ENRICHMENT_INPUT_LABEL,
  ENRICHMENT_SAVING_LABEL,
  ENRICHMENT_SUBMIT_LABEL,
  ENRICHMENT_ADDED,
  canSubmitEnrichment,
  validateEnrichmentDraft,
} from '../../lib/eventEnrichments'
import {
  ENRICHMENT_IMAGE_BAD_TYPE,
  enrichmentImageFileInputAttributes,
  pickEnrichmentImageFiles,
  prepareEnrichmentImagesInOrder,
  sendEnrichment,
  type PreparedEnrichmentImage,
  type SendEnrichmentResult,
} from '../../lib/enrichmentImages'
import { EVENT_MEDIA_COMPRESS_FAIL } from '../../lib/eventMedia'
import { useAuth } from '../../lib/auth'
import {
  enrichmentDraftKey,
  forgetEnrichmentDraft,
  readEnrichmentDraft,
  saveEnrichmentDraft,
  type EnrichmentDraftImage,
} from '../../lib/enrichmentDrafts'
import { useIsDesktop } from '../../lib/useMediaQuery'
import { Button, IconButton } from '../ui/Button'
import { FieldLabel } from '../ui/FieldLabel'
import { useToast } from '../ui/Toast'

function hasDraggedFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files')
}

function growInput(element: HTMLTextAreaElement) {
  element.style.height = 'auto'
  const borders = element.offsetHeight - element.clientHeight
  element.style.height = `${element.scrollHeight + borders}px`
}

/** The form that adds an העשרה: text, up to 5 images, or both. */
export function EnrichmentComposer({
  eventId,
  onDraftChange,
  onAdded,
}: {
  eventId: string
  /** Whether something was typed or attached and not yet saved. */
  onDraftChange?: (hasDraft: boolean) => void
  onAdded: () => void
}) {
  const { show } = useToast()
  const isDesktop = useIsDesktop()
  const { user } = useAuth()
  const draftKey = enrichmentDraftKey(user?.id, eventId)
  const [draft, setDraft] = useState(() => readEnrichmentDraft(draftKey).text)
  const [images, setImages] = useState<EnrichmentDraftImage[]>(
    () => readEnrichmentDraft(draftKey).images,
  )
  const [preparing, setPreparing] = useState(0)
  const [saving, setSaving] = useState(false)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const dragDepthRef = useRef(0)
  const unmountedRef = useRef(false)
  const addingRef = useRef(false)

  // Leaving for another event and coming back finds the unsent text and images.
  useEffect(() => {
    saveEnrichmentDraft(draftKey, { text: draft, images })
  }, [draftKey, draft, images])

  useEffect(() => {
    if (inputRef.current?.value) growInput(inputRef.current)
  }, [])

  useEffect(() => {
    unmountedRef.current = false
    return () => {
      unmountedRef.current = true
    }
  }, [])

  const hasDraft = draft.trim() !== '' || images.length > 0 || preparing > 0
  useEffect(() => {
    onDraftChange?.(hasDraft)
  }, [hasDraft, onDraftChange])

  const busy = saving || preparing > 0
  const capReached = images.length + preparing >= ENRICHMENT_IMAGES_MAX

  async function addFiles(files: File[]) {
    // One pick at a time: a pick made while another is being prepared is ignored
    // (the picker and drop area are disabled meanwhile), so the order and the cap hold.
    if (addingRef.current) return
    const picked = pickEnrichmentImageFiles(files, images.length + preparing)
    if (picked.unsupported > 0) show(ENRICHMENT_IMAGE_BAD_TYPE, 'alert')
    if (picked.overCap > 0) show(ENRICHMENT_IMAGES_CAP_ERROR, 'alert')
    if (picked.accepted.length === 0) return
    addingRef.current = true
    setPreparing((count) => count + picked.accepted.length)
    try {
      await prepareEnrichmentImagesInOrder(picked.accepted, (result) => {
        if (unmountedRef.current) return
        setPreparing((count) => count - 1)
        addPreparedImage(result)
      })
    } finally {
      addingRef.current = false
      if (!unmountedRef.current) setPreparing(0)
    }
  }

  function addPreparedImage(result: PreparedEnrichmentImage) {
    if (!result.ok) {
      show(result.error, 'alert')
      return
    }
    try {
      const key = crypto.randomUUID()
      const image = { key, blob: result.blob, previewUrl: URL.createObjectURL(result.blob) }
      setImages((current) => [...current, image])
    } catch {
      show(EVENT_MEDIA_COMPRESS_FAIL, 'alert')
    }
  }

  function onPick(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    void addFiles(files)
  }

  function removeImage(key: string) {
    const removed = images.find((image) => image.key === key)
    if (removed) URL.revokeObjectURL(removed.previewUrl)
    setImages((current) => current.filter((image) => image.key !== key))
  }

  function clearDraft() {
    images.forEach((image) => URL.revokeObjectURL(image.previewUrl))
    setImages([])
    setDraft('')
    if (inputRef.current) inputRef.current.style.height = 'auto'
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const checked = validateEnrichmentDraft(draft, images.length)
    if (!checked.ok || busy) return
    setSaving(true)
    // Not offered again to someone who leaves and returns while it is being sent.
    forgetEnrichmentDraft(draftKey)
    let sent: SendEnrichmentResult
    try {
      sent = await sendEnrichment({
        eventId,
        body: checked.body,
        blobs: images.map((image) => image.blob),
      })
    } catch {
      sent = { ok: false, error: ENRICHMENT_ADD_ERROR }
    } finally {
      setSaving(false)
    }
    if (!sent.ok) {
      saveEnrichmentDraft(draftKey, { text: draft, images })
      show(sent.error, 'alert')
      return
    }
    clearDraft()
    show(ENRICHMENT_ADDED, 'done')
    onAdded()
  }

  function onDragEnter(event: DragEvent<HTMLFormElement>) {
    if (!hasDraggedFiles(event)) return
    event.preventDefault()
    dragDepthRef.current += 1
    setDragging(true)
  }

  function onDragOver(event: DragEvent<HTMLFormElement>) {
    if (!hasDraggedFiles(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = capReached || busy ? 'none' : 'copy'
  }

  function onDragLeave(event: DragEvent<HTMLFormElement>) {
    if (!hasDraggedFiles(event)) return
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) setDragging(false)
  }

  function onDrop(event: DragEvent<HTMLFormElement>) {
    if (!hasDraggedFiles(event)) return
    event.preventDefault()
    dragDepthRef.current = 0
    setDragging(false)
    if (busy) return
    void addFiles(Array.from(event.dataTransfer.files))
  }

  return (
    <form
      className={
        dragging ? 'enrichments__form enrichments__form--dragging stack-3' : 'enrichments__form stack-3'
      }
      onSubmit={(event) => void submit(event)}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {dragging ? (
        <div className="enrichments__drop" aria-hidden="true">
          <p className="t-body">{capReached ? ENRICHMENT_IMAGES_CAP_ERROR : 'שחררו כאן כדי לצרף'}</p>
        </div>
      ) : null}
      <div className="field">
        <FieldLabel htmlFor="enrichment-input">{ENRICHMENT_INPUT_LABEL}</FieldLabel>
        <div className="field__control">
          <textarea
            id="enrichment-input"
            ref={inputRef}
            className="field__input enrichments__input"
            dir="rtl"
            rows={3}
            placeholder="מה כדאי שהבאים אחריכם ידעו על האירוע?"
            value={draft}
            readOnly={saving}
            onChange={(event) => {
              setDraft(event.target.value)
              growInput(event.target)
            }}
          />
        </div>
      </div>

      {images.length > 0 ? (
        <ul className="enrichments__previews">
          {images.map((image) => (
            <li key={image.key} className="enrichments__preview">
              <img src={image.previewUrl} alt="" className="enrichments__preview-img" />
              <IconButton
                label="הסרת התמונה"
                disabled={saving}
                className="enrichments__preview-remove"
                onClick={() => removeImage(image.key)}
              >
                <X size={16} aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="enrichments__attach">
        <input
          ref={fileInputRef}
          className="visually-hidden"
          type="file"
          disabled={capReached || busy}
          onChange={onPick}
          {...enrichmentImageFileInputAttributes}
        />
        <Button
          variant="secondary"
          disabled={capReached || busy}
          icon={<ImagePlus size={20} strokeWidth={1.75} />}
          onClick={() => fileInputRef.current?.click()}
        >
          הוספת תמונות
        </Button>
        <p className="t-caption text-muted">
          {images.length}/{ENRICHMENT_IMAGES_MAX}
        </p>
      </div>
      {isDesktop && !capReached ? (
        <p className="field__hint">אפשר גם לגרור לכאן תמונות.</p>
      ) : null}

      <Button
        type="submit"
        disabled={!canSubmitEnrichment({ text: draft, imageCount: images.length, busy })}
        loading={saving}
        loadingLabel={ENRICHMENT_SAVING_LABEL}
      >
        {ENRICHMENT_SUBMIT_LABEL}
      </Button>
    </form>
  )
}
