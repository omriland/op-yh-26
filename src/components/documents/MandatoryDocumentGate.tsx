import { useAuth } from '../../lib/auth'
import { shouldBlockForDocuments, type PendingDocument } from '../../lib/documents/pendingDocuments'
import { SignDocumentDialog } from './SignDocumentDialog'

type MandatoryDocumentGateProps = {
  pending: PendingDocument[] | null
  userId: string
  /** Called for an item that was signed, or put off because signing it failed. */
  onDismiss: (documentId: string) => void
}

/** Holds the member on one unsigned mandatory item at a time until none are left. */
export function MandatoryDocumentGate({ pending, userId, onDismiss }: MandatoryDocumentGateProps) {
  const { signOut } = useAuth()
  if (!pending || !shouldBlockForDocuments(pending)) return null
  const item = pending[0]
  return (
    <SignDocumentDialog
      item={item}
      userId={userId}
      onSigned={() => onDismiss(item.id)}
      blockingExits={{ signOut: () => void signOut(), postpone: () => onDismiss(item.id) }}
    />
  )
}
