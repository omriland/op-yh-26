import { supabase } from '../supabase'

const DOCUMENT_SIGNATURE_BUCKET = 'document-signatures'
export const SIGNATURE_SAVE_FAILED = 'שמירת החתימה נכשלה. נסו שוב.'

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

/** `alreadySigned` means an earlier signature stands and this drawing was not kept. */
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
