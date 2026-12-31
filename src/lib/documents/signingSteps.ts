import type { DocumentKind } from './documentsDashboard'

/** A zoomed screen can stop a fraction of a pixel short of the real bottom. */
const SCROLL_END_TOLERANCE_PX = 1

export function hasScrolledToEnd(box: {
  scrollTop: number
  clientHeight: number
  scrollHeight: number
}): boolean {
  return box.scrollTop + box.clientHeight >= box.scrollHeight - SCROLL_END_TOLERANCE_PX
}

export type SignatureInput = 'drawn' | 'typed'

/** What the member may sign with now, or null while the item was not yet read. */
export function revealedSignatureInput(progress: {
  kind: DocumentKind
  hasOpenedDocument: boolean
  hasScrolledToMessageEnd: boolean
}): SignatureInput | null {
  if (progress.kind === 'document') return progress.hasOpenedDocument ? 'drawn' : null
  return progress.hasScrolledToMessageEnd ? 'typed' : null
}
