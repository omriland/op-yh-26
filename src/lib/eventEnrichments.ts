import { supabase } from './supabase'

export type EventEnrichment = {
  id: string
  event_id: string
  author_id: string | null
  author_name: string | null
  author_callsign: string | null
  body: string
  image_paths: string[]
  is_gold: boolean
  created_at: string
}

export const ENRICHMENTS_LABEL = 'העשרות'
export const ENRICHMENT_INPUT_LABEL = 'הוספת העשרה'
export const ENRICHMENT_SUBMIT_LABEL = 'הוספה'
export const ENRICHMENT_SAVING_LABEL = 'מוסיף…'
export const ENRICHMENTS_EMPTY = 'עדיין אין העשרות'
export const ENRICHMENTS_LOADING = 'טוען העשרות…'
export const ENRICHMENTS_LOAD_ERROR = 'לא הצלחנו לטעון את ההעשרות. נסו שוב.'
export const ENRICHMENTS_RETRY_LABEL = 'נסו שוב'
export const ENRICHMENT_ADD_ERROR = 'ההעשרה לא נשמרה. הטקסט והתמונות נשארו, נסו שוב.'
export const ENRICHMENT_EMPTY_ERROR = 'כתבו טקסט או צרפו תמונה.'
export const ENRICHMENT_IMAGES_CAP_ERROR = 'ניתן לצרף עד 5 תמונות להעשרה.'
export const ENRICHMENT_GOLD_ERROR = 'לא הצלחנו לעדכן את העשרת הזהב. נסו שוב.'
export const ENRICHMENT_ADDED = 'ההעשרה נוספה'
export const DELETED_AUTHOR_LABEL = 'משתמש שנמחק'

export const ENRICHMENT_IMAGES_MAX = 5

const TIME_ZONE = 'Asia/Jerusalem'

const timestampFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function sortEnrichmentsOldestFirst(items: readonly EventEnrichment[]): EventEnrichment[] {
  return [...items].sort((a, b) => {
    const byTime = Date.parse(a.created_at) - Date.parse(b.created_at)
    if (byTime !== 0) return byTime
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
}

export type EnrichmentBodyCheck = { ok: true; body: string } | { ok: false; reason: 'empty' }

/** Plain text only: trims the outside, unifies line breaks, keeps everything else as typed. */
export function validateEnrichmentBody(raw: string): EnrichmentBodyCheck {
  const body = raw.replace(/\r\n?/g, '\n').trim()
  if (body === '') return { ok: false, reason: 'empty' }
  return { ok: true, body }
}

export type EnrichmentDraftCheck =
  | { ok: true; body: string }
  | { ok: false; reason: 'empty' | 'too_many' }

/** A draft needs text, images, or both, and at most ENRICHMENT_IMAGES_MAX images. */
export function validateEnrichmentDraft(rawText: string, imageCount: number): EnrichmentDraftCheck {
  if (imageCount > ENRICHMENT_IMAGES_MAX) return { ok: false, reason: 'too_many' }
  const textCheck = validateEnrichmentBody(rawText)
  if (textCheck.ok) return textCheck
  if (imageCount > 0) return { ok: true, body: '' }
  return { ok: false, reason: 'empty' }
}

export function canSubmitEnrichment(draft: { text: string; imageCount: number; busy: boolean }): boolean {
  return !draft.busy && validateEnrichmentDraft(draft.text, draft.imageCount).ok
}

/** The Hebrew message for an error code from add_event_enrichment. */
export function enrichmentSaveError(code: string): string {
  if (code === 'too_many_images') return ENRICHMENT_IMAGES_CAP_ERROR
  if (code === 'enrichment_empty') return ENRICHMENT_EMPTY_ERROR
  return ENRICHMENT_ADD_ERROR
}

type EnrichmentRow = Omit<EventEnrichment, 'image_paths'> & { image_paths?: unknown }

/** Turns a server row into an enrichment; a missing or null image list becomes empty. */
export function mapEnrichmentRow(row: EnrichmentRow): EventEnrichment {
  const imagePaths = Array.isArray(row.image_paths)
    ? row.image_paths.filter((path): path is string => typeof path === 'string')
    : []
  return { ...row, image_paths: imagePaths }
}

/** `DD.MM.YYYY, HH:mm` in Israel time, or an empty string for an invalid date. */
export function formatEnrichmentTimestamp(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Map(timestampFormatter.formatToParts(date).map((part) => [part.type, part.value]))
  const day = `${parts.get('day')}.${parts.get('month')}.${parts.get('year')}`
  return `${day}, ${parts.get('hour')}:${parts.get('minute')}`
}

export function enrichmentsHeading(count: number): string {
  return `${ENRICHMENTS_LABEL} (${count})`
}

export function goldToggleLabel(isGold: boolean): string {
  return isGold ? 'בטלו העשרת זהב' : 'סמנו כהעשרת זהב'
}

/** Name and callsign as the author is known today; a neutral label when the name is gone. */
export function enrichmentAuthorLabel(item: EventEnrichment): string {
  const name = item.author_name?.trim()
  if (!name) return DELETED_AUTHOR_LABEL
  const callsign = item.author_callsign?.trim()
  return callsign ? `${name} (${callsign})` : name
}

/** A new list where only the chosen comment has the given gold flag. */
export function setEnrichmentGold(
  items: readonly EventEnrichment[],
  id: string,
  isGold: boolean,
): EventEnrichment[] {
  return items.map((item) => (item.id === id ? { ...item, is_gold: isGold } : item))
}

/**
 * The list with every gold change that is still being saved laid over it, so a
 * list that was requested before the change cannot undo the star on screen.
 */
export function applyPendingGold(
  items: readonly EventEnrichment[],
  pendingGold: ReadonlyMap<string, boolean>,
): EventEnrichment[] {
  return items.map((item) => {
    const pending = pendingGold.get(item.id)
    return pending === undefined || pending === item.is_gold ? item : { ...item, is_gold: pending }
  })
}

export async function listEventEnrichments(eventId: string): Promise<EventEnrichment[] | null> {
  const { data, error } = await supabase.rpc('list_event_enrichments', { p_event_id: eventId })
  if (error || !data) return null
  return sortEnrichmentsOldestFirst((data as EnrichmentRow[]).map(mapEnrichmentRow))
}

/**
 * Whether deleting this event could delete an העשרה with it. True when the
 * server cannot answer, so an event is never dropped on a guess.
 */
export async function eventMayHaveEnrichments(eventId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('event_enrichments')
    .select('id')
    .eq('event_id', eventId)
    .limit(1)
  if (error || !data) return true
  return data.length > 0
}

export type AddEnrichmentResult = { ok: true } | { ok: false; error: string }

/** Saves a comment with its uploaded images. The database fills in the author and the time. */
export async function addEventEnrichment(
  eventId: string,
  body: string,
  imagePaths: readonly string[],
): Promise<AddEnrichmentResult> {
  const { error } = await supabase.rpc('add_event_enrichment', {
    p_event_id: eventId,
    p_body: body,
    p_image_paths: [...imagePaths],
  })
  if (error) return { ok: false, error: error.message }
  return { ok: true }
}

export async function setEventEnrichmentGold(id: string, isGold: boolean): Promise<boolean> {
  const { error } = await supabase.rpc('set_event_enrichment_gold', {
    p_enrichment_id: id,
    p_gold: isGold,
  })
  return !error
}
