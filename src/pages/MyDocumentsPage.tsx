import { useCallback, useEffect, useState } from 'react'
import { FileSignature } from 'lucide-react'
import { SignDocumentDialog } from '../components/documents/SignDocumentDialog'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { EventListSkeleton } from '../components/ui/Skeleton'
import { StampChip } from '../components/ui/StampChip'
import { signatureStampDescriptor } from '../lib/documents/documentStatus'
import { loadMyDocuments, type MyDocument } from '../lib/documents/myDocuments'
import { formatDate } from '../lib/format'
import type { StampDescriptor } from '../lib/status'

const MY_DOCUMENT_STAMPS: Record<'signed' | 'overdue' | 'pending', StampDescriptor> = {
  signed: { label: 'נחתם', tone: 'done' },
  overdue: { label: 'באיחור', tone: 'alert' },
  pending: { label: 'ממתין לחתימה', tone: 'pending' },
}

type MyDocumentsPageProps = {
  userId: string
  /** A "view as" session cannot sign for the member. */
  viewOnly: boolean
  /** Changes when an item is signed in the login gate, over this page. */
  pendingCount: number
}

export function MyDocumentsPage({ userId, viewOnly, pendingCount }: MyDocumentsPageProps) {
  const { documents, failed, reload } = useMyDocuments(userId, pendingCount)
  const [openedId, setOpenedId] = useState<string | null>(null)
  const openedDocument = documents?.find((document) => document.id === openedId)

  function closeAfterSigning() {
    setOpenedId(null)
    reload()
  }

  return (
    <>
      <div className="page-head">
        <h1 className="t-title">המסמכים שלי</h1>
      </div>
      <MyDocumentList documents={documents} failed={failed} onReload={reload} onOpen={setOpenedId} />
      {openedDocument ? (
        <SignDocumentDialog
          item={openedDocument}
          userId={userId}
          signedAt={openedDocument.signed_at}
          viewOnly={viewOnly}
          onSigned={closeAfterSigning}
          onClose={() => setOpenedId(null)}
        />
      ) : null}
    </>
  )
}

/** A reload keeps the rows on screen until the new ones arrive. */
function useMyDocuments(userId: string, pendingCount: number) {
  const [documents, setDocuments] = useState<MyDocument[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    setFailed(false)
    loadMyDocuments(userId)
      .then((rows) => {
        if (active) setDocuments(rows)
      })
      .catch((error: unknown) => {
        console.error('[my documents] load failed', error)
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [userId, attempt, pendingCount])

  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  return { documents, failed, reload }
}

function MyDocumentList({
  documents,
  failed,
  onReload,
  onOpen,
}: {
  documents: MyDocument[] | null
  failed: boolean
  onReload: () => void
  onOpen: (documentId: string) => void
}) {
  if (failed) {
    return (
      <EmptyState
        icon={<FileSignature size={32} strokeWidth={1.5} />}
        title="טעינת המסמכים נכשלה"
        caption="בדקו את החיבור ונסו שוב."
        action={
          <Button variant="secondary" onClick={onReload}>
            רענון
          </Button>
        }
      />
    )
  }
  if (!documents) return <EventListSkeleton count={3} />
  if (documents.length === 0) {
    return (
      <EmptyState
        icon={<FileSignature size={32} strokeWidth={1.5} />}
        title="אין מסמכים"
        caption="כשתתבקשו לחתום, הבקשה תופיע כאן."
      />
    )
  }
  return (
    <ul className="stack-3">
      {documents.map((document) => (
        <MyDocumentRow key={document.id} document={document} onOpen={onOpen} />
      ))}
    </ul>
  )
}

function MyDocumentRow({
  document,
  onOpen,
}: {
  document: MyDocument
  onOpen: (documentId: string) => void
}) {
  // An optional item is never late.
  const deadline = document.is_mandatory ? document.due_date : null
  const { state } = signatureStampDescriptor(document.signed_at, deadline, new Date())
  const kind = document.kind === 'message' ? 'הודעה' : 'מסמך'

  return (
    <li className="card stack-2">
      <div className="signing-request-title">
        <Button variant="ghost" onClick={() => onOpen(document.id)}>
          <bdi>{document.name}</bdi>
        </Button>
        <StampChip {...MY_DOCUMENT_STAMPS[state]} />
      </div>
      <span className="t-caption text-muted">
        {kind} · {document.is_mandatory ? 'חובה' : 'רשות'}
        {document.due_date ? (
          <>
            {' '}
            · תאריך אחרון: <span className="mono">{formatDate(document.due_date)}</span>
          </>
        ) : null}
      </span>
    </li>
  )
}
