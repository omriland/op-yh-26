import { describe, expect, it } from 'vitest'
import {
  enrichmentDraftKey,
  forgetEnrichmentDraft,
  readEnrichmentDraft,
  saveEnrichmentDraft,
} from './enrichmentDrafts'

const image = { key: 'i1', blob: new Blob(['x']), previewUrl: 'blob:1' }
const empty = { text: '', images: [] }

describe('unsent העשרות', () => {
  it('gives back the text and images of the same event only', () => {
    const key = enrichmentDraftKey('lead', 'ev-1')
    saveEnrichmentDraft(key, { text: 'חצי משפט', images: [image] })
    expect(readEnrichmentDraft(key)).toEqual({ text: 'חצי משפט', images: [image] })
    expect(readEnrichmentDraft(enrichmentDraftKey('lead', 'ev-2'))).toEqual(empty)
  })

  it('does not show one person’s draft to another on the same computer', () => {
    saveEnrichmentDraft(enrichmentDraftKey('lead', 'ev-3'), { text: 'פרטי', images: [] })
    expect(readEnrichmentDraft(enrichmentDraftKey('other', 'ev-3'))).toEqual(empty)
  })

  it('keeps a draft with images and no text', () => {
    const key = enrichmentDraftKey('lead', 'ev-4')
    saveEnrichmentDraft(key, { text: '', images: [image] })
    expect(readEnrichmentDraft(key).images).toEqual([image])
  })

  it('is empty after the person cleared it, or after it was sent', () => {
    const key = enrichmentDraftKey('lead', 'ev-5')
    saveEnrichmentDraft(key, { text: 'א', images: [] })
    saveEnrichmentDraft(key, { text: '  ', images: [] })
    expect(readEnrichmentDraft(key)).toEqual(empty)
    saveEnrichmentDraft(key, { text: 'ב', images: [] })
    forgetEnrichmentDraft(key)
    expect(readEnrichmentDraft(key)).toEqual(empty)
  })
})
