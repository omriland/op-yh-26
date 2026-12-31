import { fieldsMatchQuery, sortByCallsignForNumericQuery } from '../searchQuery'
import { supabase } from '../supabase'
import type { DocumentAudienceKind } from './documentAudience'
import { documentStoragePath, hasVisibleText } from './documentSignature'
import { isOverdue } from './documentStatus'

export type DocumentKind = 'document' | 'message'

export const DOCUMENT_NAME_MAX = 200
export const DOCUMENT_BODY_MAX = 5000
const DOCUMENT_FILE_MAX_BYTES = 20 * 1024 * 1024
const DOCUMENT_BUCKET = 'documents'
export const PUBLISH_FAILED = 'פרסום הבקשה נכשל. בדקו את החיבור ונסו שוב.'

type SignerRow = { signed_at: string | null; due_date: string | null }

/** A row of `report_document_status_summary`. */
export type RequestSummary = {
  document_id: string
  name: string
  kind: DocumentKind
  is_mandatory: boolean
  is_published: boolean
  due_date: string | null
  audience_size: number
  signed_count: number
  overdue_count: number
}

/** A row of `report_document_signatures`: one person who is asked, signed or not. */
export type DocumentSigner = {
  user_id: string
  full_name: string
  callsign: string
  signed_at: string | null
}

export async function loadAllRequestsSummary(): Promise<RequestSummary[]> {
  const { data, error } = await supabase.rpc('report_document_status_summary')
  if (error) throw new Error(error.message)
  return (data ?? []) as RequestSummary[]
}

export async function loadDocumentSignatures(documentId: string): Promise<DocumentSigner[]> {
  const { data, error } = await supabase.rpc('report_document_signatures', {
    p_document_id: documentId,
  })
  if (error) throw new Error(error.message)
  return (data ?? []) as DocumentSigner[]
}

/** The overview tiles. A draft asks nobody yet, so it is not counted. */
export function requestTotals(requests: readonly RequestSummary[]) {
  const published = requests.filter((request) => request.is_published)
  const sum = (count: (request: RequestSummary) => number) =>
    published.reduce((total, request) => total + count(request), 0)
  return {
    requests: published.length,
    signed: sum((request) => request.signed_count),
    unsigned: sum((request) => request.audience_size - request.signed_count),
    overdue: sum((request) => request.overdue_count),
  }
}

export function signedCount(rows: readonly SignerRow[]): number {
  return rows.filter((row) => row.signed_at !== null).length
}

export function overdueCount(rows: readonly SignerRow[], now: Date): number {
  return rows.filter((row) => row.signed_at === null && isOverdue(row.due_date, now)).length
}

export type SigningRequestForm = {
  name: string
  kind: DocumentKind | null
  bodyText: string
  isMandatory: boolean
  /** YYYY-MM-DD, or empty for no due date. */
  dueDate: string
  audienceKind: DocumentAudienceKind
}

/** The new row, always a draft. Each kind keeps only its own content. */
export function documentInsertRow(form: SigningRequestForm & { documentId: string }) {
  if (!form.kind) return null
  const isMessage = form.kind === 'message'
  return {
    id: form.documentId,
    name: form.name.trim(),
    kind: form.kind,
    body_text: isMessage ? form.bodyText : null,
    storage_path: isMessage ? null : documentStoragePath(form.documentId),
    is_mandatory: form.isMandatory,
    due_date: form.dueDate || null,
    audience_kind: form.audienceKind,
    is_published: false,
  }
}

type DocumentInsertRow = NonNullable<ReturnType<typeof documentInsertRow>>

export type SigningRequestDraft = SigningRequestForm & {
  file: File | null
  chosenUserIds: readonly string[]
}

export type SigningRequestErrors = Partial<
  Record<'name' | 'kind' | 'bodyText' | 'file' | 'dueDate' | 'audience', string>
>

/** Some systems report no type at all for a picked PDF; then the name decides. */
function isPdfFile(file: File): boolean {
  if (file.type) return file.type === 'application/pdf'
  return file.name.toLowerCase().endsWith('.pdf')
}

function documentFileError(file: File | null): string | undefined {
  if (!file) return 'בחרו קובץ PDF.'
  if (!isPdfFile(file)) return 'אפשר להעלות רק קובץ PDF.'
  if (file.size > DOCUMENT_FILE_MAX_BYTES) return 'הקובץ גדול מדי. אפשר להעלות עד 20MB.'
  return undefined
}

export function signingRequestErrors(
  draft: SigningRequestDraft,
  now = new Date(),
): SigningRequestErrors {
  const errors: SigningRequestErrors = {}
  if (!hasVisibleText(draft.name)) errors.name = 'כתבו שם לבקשה.'
  if (!draft.kind) errors.kind = 'בחרו מסמך או הודעה.'
  if (draft.kind === 'message' && !hasVisibleText(draft.bodyText)) {
    errors.bodyText = 'כתבו את נוסח ההודעה.'
  }
  const fileError = draft.kind === 'document' ? documentFileError(draft.file) : undefined
  if (fileError) errors.file = fileError
  // The due date is optional. One that is set must be today or later in Israel.
  if (draft.dueDate && isOverdue(draft.dueDate, now)) {
    errors.dueDate = 'התאריך האחרון לחתימה כבר עבר. בחרו את היום או תאריך מאוחר יותר.'
  }
  if (draft.audienceKind === 'chosen' && draft.chosenUserIds.length === 0) {
    errors.audience = 'בחרו לפחות אדם אחד.'
  }
  return errors
}

/** Editing a field clears its own error; the other fields keep theirs. */
export function errorsAfterDraftChange(
  errors: SigningRequestErrors,
  change: Partial<SigningRequestDraft>,
): SigningRequestErrors {
  const remaining = { ...errors }
  if ('name' in change) delete remaining.name
  if ('kind' in change) delete remaining.kind
  if ('bodyText' in change) delete remaining.bodyText
  if ('file' in change) delete remaining.file
  if ('dueDate' in change) delete remaining.dueDate
  if ('audienceKind' in change || 'chosenUserIds' in change) delete remaining.audience
  return remaining
}

/** The people who can still be added to a chosen audience. */
export function audiencePickerOptions<T extends { id: string; full_name: string; callsign: string }>(
  roster: readonly T[],
  chosenUserIds: readonly string[],
  query: string,
): T[] {
  const taken = new Set(chosenUserIds)
  const needle = query.trim()
  const matches = roster.filter(
    (person) =>
      !taken.has(person.id) &&
      (!needle || fieldsMatchQuery([person.full_name, person.callsign], needle)),
  )
  return sortByCallsignForNumericQuery(matches, needle)
}

async function uploadDocumentFile(storagePath: string, file: File): Promise<boolean> {
  // Storage takes the type from the blob itself, and the bucket accepts only PDF.
  const pdf = file.slice(0, file.size, 'application/pdf')
  const { error } = await supabase.storage
    .from(DOCUMENT_BUCKET)
    .upload(storagePath, pdf, { upsert: false })
  if (error) console.error('[signing request] file upload failed', error.message)
  return !error
}

async function insertDraftDocument(row: DocumentInsertRow): Promise<boolean> {
  const { error } = await supabase.from('documents').insert(row)
  if (error) console.error('[signing request] insert failed', error.message)
  return !error
}

async function insertChosenAudience(
  documentId: string,
  chosenUserIds: readonly string[],
): Promise<boolean> {
  const { error } = await supabase
    .from('document_audience')
    .insert(chosenUserIds.map((userId) => ({ document_id: documentId, user_id: userId })))
  if (error) console.error('[signing request] audience insert failed', error.message)
  return !error
}

async function publishDocument(documentId: string): Promise<boolean> {
  const { error } = await supabase
    .from('documents')
    .update({ is_published: true })
    .eq('id', documentId)
  if (error) console.error('[signing request] publish failed', error.message)
  return !error
}

/** A publish whose answer was lost may still have gone through. */
async function isDocumentPublished(documentId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('documents')
    .select('is_published')
    .eq('id', documentId)
    .maybeSingle()
  if (error) console.error('[signing request] publish check failed', error.message)
  return data?.is_published === true
}

/** Removes what a failed save left. A published request is never removed. */
async function discardDraftDocument(row: DocumentInsertRow): Promise<void> {
  const { error } = await supabase
    .from('documents')
    .delete()
    .eq('id', row.id)
    .eq('is_published', false)
  if (error) console.error('[signing request] draft cleanup failed', error.message)
  if (!row.storage_path) return
  const removal = await supabase.storage.from(DOCUMENT_BUCKET).remove([row.storage_path])
  if (removal.error) console.error('[signing request] file cleanup failed', removal.error.message)
}

/** The file and the audience must be in place before the database allows publishing. */
async function saveAndPublish(row: DocumentInsertRow, draft: SigningRequestDraft): Promise<boolean> {
  if (row.storage_path) {
    if (!draft.file || !(await uploadDocumentFile(row.storage_path, draft.file))) return false
  }
  if (!(await insertDraftDocument(row))) return false
  if (row.audience_kind === 'chosen') {
    if (!(await insertChosenAudience(row.id, draft.chosenUserIds))) return false
  }
  return (await publishDocument(row.id)) || isDocumentPublished(row.id)
}

export async function publishSigningRequest(
  draft: SigningRequestDraft,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const row = documentInsertRow({ ...draft, documentId: crypto.randomUUID() })
  if (!row) return { ok: false, error: PUBLISH_FAILED }
  if (await saveAndPublish(row, draft)) return { ok: true }
  await discardDraftDocument(row)
  return { ok: false, error: PUBLISH_FAILED }
}
