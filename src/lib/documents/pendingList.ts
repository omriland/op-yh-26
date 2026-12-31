import type { PendingDocument } from './pendingDocuments'

/** A check that failed never drops what is already known to be unsigned. */
export function keepKnownPending(
  known: PendingDocument[] | null,
  fetched: PendingDocument[] | null,
): PendingDocument[] | null {
  return fetched ?? known
}

/** Leaves out the items signed or put off since the page was loaded. */
export function withoutDismissed(
  pending: PendingDocument[] | null,
  dismissedIds: readonly string[],
): PendingDocument[] | null {
  return pending?.filter((document) => !dismissedIds.includes(document.id)) ?? null
}
