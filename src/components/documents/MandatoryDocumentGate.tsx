import { shouldBlockForDocuments, type PendingDocument } from '../../lib/documents/pendingDocuments'
import { SignDocumentDialog } from './SignDocumentDialog'

type MandatoryDocumentGateProps = {
  pending: PendingDocument[] | null
  userId: string
  onSigned: () => void
}

/** Holds the member on one unsigned mandatory item at a time until none are left. */
export function MandatoryDocumentGate({ pending, userId, onSigned }: MandatoryDocumentGateProps) {
  if (!pending || !shouldBlockForDocuments(pending)) return null
  return <SignDocumentDialog item={pending[0]} userId={userId} onSigned={onSigned} />
}
