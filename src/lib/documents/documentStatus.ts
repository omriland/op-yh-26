import { israelToday } from '../availability'

export type DocumentSignatureStamp =
  | { state: 'signed'; signedAt: string }
  | { state: 'overdue' }
  | { state: 'pending' }

/** `dueDate` is a YYYY-MM-DD Israel calendar day, and the whole of that day is still on time. */
export function isOverdue(dueDate: string | null, now: Date): boolean {
  if (!dueDate) return false
  return israelToday(now) > dueDate
}

export function signatureStampDescriptor(
  signedAt: string | null,
  dueDate: string | null,
  now: Date,
): DocumentSignatureStamp {
  if (signedAt) return { state: 'signed', signedAt }
  return { state: isOverdue(dueDate, now) ? 'overdue' : 'pending' }
}
