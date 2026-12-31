import { supabase } from '../supabase'

const DOCUMENT_BUCKET = 'documents'
const DOCUMENT_LINK_SECONDS = 60 * 60
/** A link this close to its end is replaced, so the viewer has time to fetch the file. */
const DOCUMENT_LINK_MARGIN_SECONDS = 5 * 60
const DOCUMENT_SIGNATURE_BUCKET = 'document-signatures'
export const SIGNATURE_SAVE_FAILED = 'שמירת החתימה נכשלה. נסו שוב.'
export const TYPED_SIGNATURE_MISSING = 'כתבו את שמכם המלא.'
export const TYPED_SIGNATURE_MAX = 200

export function documentStoragePath(documentId: string): string {
  return `${documentId}.pdf`
}

/** One write-once file per signature, named by the signature's own id. */
export function signatureStoragePath(signatureId: string): string {
  return `${signatureId}.png`
}

/** Spaces and zero-width characters, the same ones the database treats as blank. */
const INVISIBLE_CHARACTERS = /\s|\u180E|\u200B|\u200C|\u200D|\u2060/g

export function hasVisibleText(text: string): boolean {
  return text.replace(INVISIBLE_CHARACTERS, '').length > 0
}

export function isValidTypedSignature(typedName: string): boolean {
  return hasVisibleText(typedName)
}

/** A short-lived link to a signing request's PDF, or null when it cannot be made. */
export async function createDocumentFileLink(storagePath: string): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from(DOCUMENT_BUCKET)
    .createSignedUrl(storagePath, DOCUMENT_LINK_SECONDS)
  if (error) console.error('[document signature] file link failed', error.message)
  return data?.signedUrl ?? null
}

/** A short-lived link to a drawn signature's image, or null when it cannot be made. */
export async function createSignatureImageLink(storagePath: string): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from(DOCUMENT_SIGNATURE_BUCKET)
    .createSignedUrl(storagePath, DOCUMENT_LINK_SECONDS)
  if (error) console.error('[document signature] image link failed', error.message)
  return data?.signedUrl ?? null
}

/** Times are in milliseconds, as Date.now() gives them. */
export function isDocumentFileLinkStale(createdAt: number, now: number): boolean {
  return now - createdAt >= (DOCUMENT_LINK_SECONDS - DOCUMENT_LINK_MARGIN_SECONDS) * 1000
}

/** `alreadySigned` means an earlier signature stands and this one was not kept. */
export type UploadSignatureResult =
  | { ok: true; alreadySigned: boolean }
  | { ok: false; error: string }

async function findOwnSignatureId(documentId: string, userId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('document_signatures')
    .select('id')
    .eq('document_id', documentId)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) console.error('[document signature] lookup failed', error.message)
  return data?.id ?? null
}

async function removeUnusedSignatureFile(storagePath: string): Promise<void> {
  const { error } = await supabase.storage.from(DOCUMENT_SIGNATURE_BUCKET).remove([storagePath])
  if (error) console.error('[document signature] cleanup failed', error.message)
}

/**
 * Saves a drawn signature: the PNG first, then its record.
 * A failed save may still have been committed, or the document may already be
 * signed, so the record is looked up before the file is removed.
 */
export async function uploadSignature(input: {
  documentId: string
  userId: string
  png: Blob
}): Promise<UploadSignatureResult> {
  const signatureId = crypto.randomUUID()
  const storagePath = signatureStoragePath(signatureId)

  const { error: uploadError } = await supabase.storage
    .from(DOCUMENT_SIGNATURE_BUCKET)
    .upload(storagePath, input.png, { contentType: 'image/png', upsert: false })
  if (uploadError) return { ok: false, error: SIGNATURE_SAVE_FAILED }

  const { error: insertError } = await supabase.from('document_signatures').insert({
    id: signatureId,
    document_id: input.documentId,
    user_id: input.userId,
    signature_kind: 'drawn',
    signature_storage_path: storagePath,
  })
  if (!insertError) return { ok: true, alreadySigned: false }

  const savedId = await findOwnSignatureId(input.documentId, input.userId)
  if (savedId === signatureId) return { ok: true, alreadySigned: false }
  await removeUnusedSignatureFile(storagePath)
  return savedId ? { ok: true, alreadySigned: true } : { ok: false, error: SIGNATURE_SAVE_FAILED }
}

/** Saves a typed-name signature of a message. A blank name saves nothing. */
export async function saveTypedSignature(input: {
  documentId: string
  userId: string
  typedName: string
}): Promise<UploadSignatureResult> {
  if (!isValidTypedSignature(input.typedName)) {
    return { ok: false, error: TYPED_SIGNATURE_MISSING }
  }

  const { error } = await supabase.from('document_signatures').insert({
    document_id: input.documentId,
    user_id: input.userId,
    signature_kind: 'typed',
    signature_text: input.typedName.trim(),
  })
  if (!error) return { ok: true, alreadySigned: false }

  const savedId = await findOwnSignatureId(input.documentId, input.userId)
  return savedId ? { ok: true, alreadySigned: true } : { ok: false, error: SIGNATURE_SAVE_FAILED }
}
