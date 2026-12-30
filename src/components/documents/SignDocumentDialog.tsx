import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { Eraser, ExternalLink } from 'lucide-react'
import {
  createDocumentFileLink,
  saveTypedSignature,
  SIGNATURE_SAVE_FAILED,
  TYPED_SIGNATURE_MAX,
  uploadSignature,
  type UploadSignatureResult,
} from '../../lib/documents/documentSignature'
import type { DocumentKind } from '../../lib/documents/documentsDashboard'
import {
  hasScrolledToEnd,
  revealedSignatureInput,
  type SignatureInput,
} from '../../lib/documents/signingSteps'
import { formatDateTime } from '../../lib/format'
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
}

type SignDocumentDialogProps = {
  item: SignableItem
  userId: string
  /** When the member already signed: the item opens read-only. */
  signedAt?: string | null
  onSigned: () => void
  /** Left out when the member may not leave before signing. */
  onClose?: () => void
}

/** Keyed by item, so nothing read or written for one item carries over to the next. */
export function SignDocumentDialog(props: SignDocumentDialogProps) {
  if (props.signedAt) {
    return <SignedItemDialog key={props.item.id} {...props} signedAt={props.signedAt} />
  }
  return <UnsignedItemDialog key={props.item.id} {...props} />
}

function SignedItemDialog({
  item,
  signedAt,
  onClose,
}: SignDocumentDialogProps & { signedAt: string }) {
  return (
    <Dialog open title={item.name} onClose={onClose} form>
      <div className="stack-4">
        <p className="signing-signed-line">
          <StampChip label="נחתם" tone="done" />
          <span className="t-caption text-muted">{formatDateTime(signedAt)}</span>
        </p>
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

function UnsignedItemDialog({ item, userId, onSigned, onClose }: SignDocumentDialogProps) {
  const [hasOpenedDocument, setHasOpenedDocument] = useState(false)
  const [hasScrolledToMessageEnd, setHasScrolledToMessageEnd] = useState(false)
  const [typedName, setTypedName] = useState('')
  const [hasInk, setHasInk] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { saving, error, save, clearError } = useSignatureSave(onSigned)
  const signatureInput = revealedSignatureInput({
    kind: item.kind,
    hasOpenedDocument,
    hasScrolledToMessageEnd,
  })
  const reachMessageEnd = useCallback(() => setHasScrolledToMessageEnd(true), [])
  const target = { documentId: item.id, userId }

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
        signatureInput ? (
          <Button
            onClick={confirmSignature}
            disabled={signatureInput === 'drawn' && !hasInk}
            loading={saving}
            loadingLabel="שומר…"
          >
            אישור וחתימה
          </Button>
        ) : null
      }
    >
      <div className="stack-4">
        {item.kind === 'document' ? (
          <DocumentFileLink
            storagePath={item.storage_path}
            onOpen={() => setHasOpenedDocument(true)}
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

function useSignatureSave(onSigned: () => void) {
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
      return
    }
    show(result.alreadySigned ? 'כבר קיימת חתימה שלכם' : 'החתימה נשמרה')
    onSigned()
  }

  return { saving, error, save, clearError: () => setError(null) }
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
}: {
  storagePath: string | null
  onOpen?: () => void
}) {
  const { link, failed, retry } = useDocumentFileLink(storagePath)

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
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onOpen}
    >
      <ExternalLink size={18} strokeWidth={1.75} aria-hidden="true" />
      פתיחת המסמך
    </a>
  )
}

function useDocumentFileLink(storagePath: string | null) {
  const [link, setLink] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    setFailed(false)
    const request = storagePath ? createDocumentFileLink(storagePath) : Promise.resolve(null)
    request
      .catch(() => null)
      .then((created) => {
        if (!active) return
        setLink(created)
        setFailed(!created)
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
    const { x, y } = canvasPoint(event)
    context.beginPath()
    context.moveTo(x, y)
  }

  function extendStroke(event: PointerEvent<HTMLCanvasElement>) {
    const context = event.currentTarget.getContext('2d')
    if (!drawingRef.current || !context) return
    const { x, y } = canvasPoint(event)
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

/** The pointer position in the canvas's own pixels, which differ from screen pixels. */
function canvasPoint(event: PointerEvent<HTMLCanvasElement>) {
  const canvas = event.currentTarget
  const box = canvas.getBoundingClientRect()
  return {
    x: (event.clientX - box.left - canvas.clientLeft) * (canvas.width / canvas.clientWidth),
    y: (event.clientY - box.top - canvas.clientTop) * (canvas.height / canvas.clientHeight),
  }
}
