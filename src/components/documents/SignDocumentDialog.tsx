import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { Eraser, ExternalLink } from 'lucide-react'
import { canvasPoint } from '../../lib/documents/canvasPoint'
import {
  createDocumentFileLink,
  createSignatureImageLink,
  isDocumentFileLinkStale,
  saveTypedSignature,
  SIGNATURE_SAVE_FAILED,
  TYPED_SIGNATURE_MAX,
  uploadSignature,
  type UploadSignatureResult,
} from '../../lib/documents/documentSignature'
import type { DocumentKind } from '../../lib/documents/documentsDashboard'
import { rememberDocumentOpened, wasDocumentOpened } from '../../lib/documents/openedDocument'
import {
  hasScrolledToEnd,
  revealedSignatureInput,
  type SignatureInput,
} from '../../lib/documents/signingSteps'
import { formatDate, formatDateTime } from '../../lib/format'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { StampChip } from '../ui/StampChip'
import { TextField } from '../ui/TextField'
import { useToast } from '../ui/Toast'

export type SignableItem = {
  id: string
  name: string
  kind: DocumentKind
  storage_path: string | null
  body_text: string | null
  due_date: string | null
  /** The member's own signature, shown when they reopen a signed item. */
  signature_kind?: 'drawn' | 'typed' | null
  signature_text?: string | null
  signature_storage_path?: string | null
}

/** The ways out of a dialog that cannot be closed. */
type BlockingExits = {
  signOut: () => void
  /** Offered only after signing this item failed. */
  postpone: () => void
}

type SignDocumentDialogProps = {
  item: SignableItem
  userId: string
  /** When the member already signed: the item opens read-only. */
  signedAt?: string | null
  /** The item opens with no way to sign it. */
  viewOnly?: boolean
  onSigned: () => void
  /** Left out when the member may not leave before signing. */
  onClose?: () => void
  blockingExits?: BlockingExits
}

/** Keyed by item, so nothing read or written for one item carries over to the next. */
export function SignDocumentDialog(props: SignDocumentDialogProps) {
  if (props.signedAt) {
    return (
      <ReadOnlyItemDialog key={props.item.id} {...props}>
        <p className="signing-signed-line">
          <StampChip label="נחתם" tone="done" />
          <span className="t-caption text-muted">{formatDateTime(props.signedAt)}</span>
        </p>
        <OwnSignature item={props.item} />
      </ReadOnlyItemDialog>
    )
  }
  if (props.viewOnly) {
    return (
      <ReadOnlyItemDialog key={props.item.id} {...props}>
        <p className="t-caption text-muted">בצפייה כמשתמש אחר אי אפשר לחתום.</p>
      </ReadOnlyItemDialog>
    )
  }
  return <UnsignedItemDialog key={props.item.id} {...props} />
}

function OwnSignature({ item }: { item: SignableItem }) {
  if (item.signature_kind === 'typed') {
    return (
      <p className="t-body">
        החתימה שלכם: <bdi>{item.signature_text}</bdi>
      </p>
    )
  }
  if (item.signature_kind === 'drawn' && item.signature_storage_path) {
    return <SignatureImage storagePath={item.signature_storage_path} />
  }
  return null
}

/** Left out when the image cannot be fetched: the signed line above still stands. */
function SignatureImage({ storagePath }: { storagePath: string }) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    createSignatureImageLink(storagePath)
      .catch(() => null)
      .then((link) => {
        if (active) setUrl(link)
      })
    return () => {
      active = false
    }
  }, [storagePath])

  if (!url) return null
  return (
    <img className="signature-image" src={url} alt="החתימה שלכם" onError={() => setUrl(null)} />
  )
}

/** The item's content under a line saying why there is nothing to sign here. */
function ReadOnlyItemDialog({
  item,
  onClose,
  children,
}: SignDocumentDialogProps & { children: ReactNode }) {
  return (
    <Dialog open title={item.name} onClose={onClose} form>
      <div className="stack-4">
        {children}
        {item.kind === 'document' ? (
          <DocumentFileLink storagePath={item.storage_path} />
        ) : (
          <p className="signing-message" tabIndex={0}>
            {item.body_text}
          </p>
        )}
      </div>
    </Dialog>
  )
}

function UnsignedItemDialog({
  item,
  userId,
  onSigned,
  onClose,
  blockingExits,
}: SignDocumentDialogProps) {
  const [hasFileFailed, setHasFileFailed] = useState(false)
  const [hasOpenedDocument, setHasOpenedDocument] = useState(() => wasDocumentOpened(item.id))
  const [hasScrolledToMessageEnd, setHasScrolledToMessageEnd] = useState(false)
  const [typedName, setTypedName] = useState('')
  const [hasInk, setHasInk] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { saving, error, hasSaveFailed, save, clearError } = useSignatureSave(onSigned)
  const signatureInput = revealedSignatureInput({
    kind: item.kind,
    hasOpenedDocument,
    hasScrolledToMessageEnd,
  })
  const reportFileFailure = useCallback(() => setHasFileFailed(true), [])
  const reachMessageEnd = useCallback(() => setHasScrolledToMessageEnd(true), [])
  const target = { documentId: item.id, userId }

  function markDocumentOpened() {
    rememberDocumentOpened(item.id)
    setHasOpenedDocument(true)
  }

  function confirmSignature() {
    if (signatureInput === 'typed') void save(() => saveTypedSignature({ ...target, typedName }))
    if (signatureInput === 'drawn') void save(() => saveDrawnSignature(canvasRef, target))
  }

  return (
    <Dialog
      open
      title={item.name}
      onClose={onClose}
      form
      footer={
        signatureInput || blockingExits ? (
          <>
            {signatureInput ? (
              <Button
                onClick={confirmSignature}
                disabled={signatureInput === 'drawn' && !hasInk}
                loading={saving}
                loadingLabel="שומר…"
              >
                אישור וחתימה
              </Button>
            ) : null}
            {blockingExits ? (
              <BlockingExitButtons
                exits={blockingExits}
                canPostpone={hasSaveFailed || hasFileFailed}
              />
            ) : null}
          </>
        ) : null
      }
    >
      <div className="stack-4">
        {item.due_date ? (
          <p className="t-caption text-muted">
            תאריך אחרון: <span className="mono">{formatDate(item.due_date)}</span>
          </p>
        ) : null}
        {item.kind === 'document' ? (
          <DocumentFileLink
            storagePath={item.storage_path}
            onOpen={markDocumentOpened}
            onFailed={reportFileFailure}
          />
        ) : (
          <MessageText text={item.body_text ?? ''} onEndReached={reachMessageEnd} />
        )}
        <SigningHint kind={item.kind} signatureInput={signatureInput} />
        {signatureInput === 'drawn' ? (
          <SignaturePad canvasRef={canvasRef} hasInk={hasInk} onInkChange={setHasInk} />
        ) : null}
        {signatureInput === 'typed' ? (
          <TextField
            label="שם מלא לחתימה"
            value={typedName}
            maxLength={TYPED_SIGNATURE_MAX}
            autoComplete="name"
            required
            onChange={(event) => {
              setTypedName(event.target.value)
              clearError()
            }}
          />
        ) : null}
        {error ? (
          <p className="field__hint field__hint--error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Dialog>
  )
}

function BlockingExitButtons({
  exits,
  canPostpone,
}: {
  exits: BlockingExits
  canPostpone: boolean
}) {
  return (
    <>
      {canPostpone ? (
        <Button variant="secondary" onClick={exits.postpone}>
          המשך בלי לחתום כרגע
        </Button>
      ) : null}
      <Button variant="ghost" onClick={exits.signOut}>
        התנתקות
      </Button>
    </>
  )
}

function useSignatureSave(onSigned: () => void) {
  const [hasSaveFailed, setHasSaveFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { show } = useToast()

  async function save(saveSignature: () => Promise<UploadSignatureResult>) {
    setSaving(true)
    setError(null)
    const result = await saveSignature().catch((thrown: unknown): UploadSignatureResult => {
      console.error('[sign dialog] save failed', thrown)
      return { ok: false, error: SIGNATURE_SAVE_FAILED }
    })
    setSaving(false)
    if (!result.ok) {
      setError(result.error)
      if (result.error === SIGNATURE_SAVE_FAILED) setHasSaveFailed(true)
      return
    }
    show(result.alreadySigned ? 'כבר קיימת חתימה שלכם' : 'החתימה נשמרה')
    onSigned()
  }

  return { saving, error, hasSaveFailed, save, clearError: () => setError(null) }
}

async function saveDrawnSignature(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  target: { documentId: string; userId: string },
): Promise<UploadSignatureResult> {
  const png = await new Promise<Blob | null>((resolve) => {
    if (canvasRef.current) canvasRef.current.toBlob(resolve, 'image/png')
    else resolve(null)
  })
  if (!png) return { ok: false, error: SIGNATURE_SAVE_FAILED }
  return uploadSignature({ ...target, png })
}

function SigningHint({
  kind,
  signatureInput,
}: {
  kind: DocumentKind
  signatureInput: SignatureInput | null
}) {
  if (signatureInput) return null
  return (
    <p className="t-caption text-muted">
      {kind === 'document'
        ? 'פתחו את המסמך כדי לחתום עליו.'
        : 'גללו עד סוף ההודעה כדי לחתום עליה.'}
    </p>
  )
}

/** Opens the PDF in the device's own viewer, which every phone has. */
function DocumentFileLink({
  storagePath,
  onOpen,
  onFailed,
}: {
  storagePath: string | null
  onOpen?: () => void
  onFailed?: () => void
}) {
  const { link, failed, retry } = useDocumentFileLink(storagePath)

  useEffect(() => {
    if (failed) onFailed?.()
  }, [failed, onFailed])

  function openUnlessStale(event: MouseEvent<HTMLAnchorElement>) {
    if (link && isDocumentFileLinkStale(link.createdAt, Date.now())) {
      event.preventDefault()
      retry()
      return
    }
    onOpen?.()
  }

  if (failed) {
    return (
      <div className="stack-3">
        <p className="t-caption text-muted" role="alert">
          טעינת המסמך נכשלה. בדקו את החיבור ונסו שוב.
        </p>
        <Button variant="secondary" onClick={retry}>
          רענון
        </Button>
      </div>
    )
  }
  if (!link) return <p className="t-caption text-muted">טוען…</p>
  return (
    <a
      className="btn btn--secondary btn--block"
      href={link.url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={openUnlessStale}
    >
      <ExternalLink size={18} strokeWidth={1.75} aria-hidden="true" />
      פתיחת המסמך
    </a>
  )
}

function useDocumentFileLink(storagePath: string | null) {
  const [link, setLink] = useState<{ url: string; createdAt: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    setFailed(false)
    setLink(null)
    const createdAt = Date.now()
    const request = storagePath ? createDocumentFileLink(storagePath) : Promise.resolve(null)
    request
      .catch(() => null)
      .then((url) => {
        if (!active) return
        setLink(url ? { url, createdAt } : null)
        setFailed(!url)
      })
    return () => {
      active = false
    }
  }, [storagePath, attempt])

  return { link, failed, retry: () => setAttempt((value) => value + 1) }
}

/** Reports the end as reached also when the whole text fits without scrolling. */
function MessageText({ text, onEndReached }: { text: string; onEndReached: () => void }) {
  const boxRef = useRef<HTMLDivElement>(null)

  const checkEnd = useCallback(() => {
    if (boxRef.current && hasScrolledToEnd(boxRef.current)) onEndReached()
  }, [onEndReached])

  useEffect(() => {
    if (!boxRef.current) return
    const observer = new ResizeObserver(checkEnd)
    observer.observe(boxRef.current)
    return () => observer.disconnect()
  }, [checkEnd])

  return (
    <div ref={boxRef} className="signing-message" tabIndex={0} onScroll={checkEnd}>
      {text}
    </div>
  )
}

/** Known limit: drawing needs a pointer, so a PDF cannot be signed by keyboard alone. */
function SignaturePad({
  canvasRef,
  hasInk,
  onInkChange,
}: {
  canvasRef: RefObject<HTMLCanvasElement | null>
  hasInk: boolean
  onInkChange: (hasInk: boolean) => void
}) {
  const drawingRef = useRef(false)

  useEffect(() => {
    if (canvasRef.current) clearSignaturePaper(canvasRef.current)
  }, [canvasRef])

  function startStroke(event: PointerEvent<HTMLCanvasElement>) {
    const context = event.currentTarget.getContext('2d')
    if (!context) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drawingRef.current = true
    const { x, y } = canvasPoint(event, event.currentTarget)
    context.beginPath()
    context.moveTo(x, y)
  }

  function extendStroke(event: PointerEvent<HTMLCanvasElement>) {
    const context = event.currentTarget.getContext('2d')
    if (!drawingRef.current || !context) return
    const { x, y } = canvasPoint(event, event.currentTarget)
    context.lineTo(x, y)
    context.stroke()
    onInkChange(true)
  }

  function endStroke() {
    drawingRef.current = false
  }

  function clearPad() {
    if (canvasRef.current) clearSignaturePaper(canvasRef.current)
    onInkChange(false)
  }

  return (
    <div className="stack-3">
      <p className="t-label">חתמו כאן באצבע או בעכבר</p>
      <canvas
        ref={canvasRef}
        className="signature-pad"
        width={600}
        height={200}
        role="img"
        aria-label="משטח חתימה"
        onPointerDown={startStroke}
        onPointerMove={extendStroke}
        onPointerUp={endStroke}
        onPointerCancel={endStroke}
      />
      <Button
        variant="ghost"
        icon={<Eraser size={18} strokeWidth={1.75} />}
        onClick={clearPad}
        disabled={!hasInk}
      >
        ניקוי החתימה
      </Button>
    </div>
  )
}

/** The paper is part of the saved image, so the ink stays readable in any theme. */
function clearSignaturePaper(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d')
  if (!context) return
  const colors = getComputedStyle(canvas)
  context.fillStyle = colors.backgroundColor
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.strokeStyle = colors.color
  context.lineWidth = 3
  context.lineCap = 'round'
  context.lineJoin = 'round'
}
