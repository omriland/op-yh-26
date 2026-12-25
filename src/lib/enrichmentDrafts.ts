export type EnrichmentDraftImage = { key: string; blob: Blob; previewUrl: string }
export type EnrichmentDraft = { text: string; images: EnrichmentDraftImage[] }

const EMPTY_DRAFT: EnrichmentDraft = { text: '', images: [] }

/** Unsent העשרות, kept in memory until they are sent or the page is reloaded. */
const unsentDrafts = new Map<string, EnrichmentDraft>()

/** One draft per person and event: a computer can be shared. */
export function enrichmentDraftKey(userId: string | undefined, eventId: string): string {
  return `${userId ?? ''}:${eventId}`
}

export function readEnrichmentDraft(key: string): EnrichmentDraft {
  return unsentDrafts.get(key) ?? EMPTY_DRAFT
}

/** Saving an empty draft forgets it. */
export function saveEnrichmentDraft(key: string, draft: EnrichmentDraft): void {
  if (draft.text.trim() === '' && draft.images.length === 0) unsentDrafts.delete(key)
  else unsentDrafts.set(key, draft)
}

export function forgetEnrichmentDraft(key: string): void {
  unsentDrafts.delete(key)
}
