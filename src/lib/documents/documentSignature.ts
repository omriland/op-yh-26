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

export function isValidTypedSignature(typedName: string): boolean {
  return typedName.trim().length > 0
}

export type UploadSignatureResult = { ok: true } | { ok: false; error: string }

/**
 * Saves a drawn signature: the PNG first, then its record.
 * A record that fails to save takes its file with it.
 */
export async function uploadSignature(input: {
  documentId: string
  userId: string
  png: Blob
}): Promise<UploadSignatureResult> {
  const signatureId = crypto.randomUUID()
  const storagePath = signatureStoragePath(signatureId)
  const files = supabase.storage.from(DOCUMENT_SIGNATURE_BUCKET)

  const { error: uploadError } = await files.upload(storagePath, input.png, {
    contentType: 'image/png',
    upsert: false,
  })
  if (uploadError) return { ok: false, error: SIGNATURE_SAVE_FAILED }

  const { error: insertError } = await supabase.from('document_signatures').insert({
    id: signatureId,
    document_id: input.documentId,
    user_id: input.userId,
    signature_kind: 'drawn',
    signature_storage_path: storagePath,
  })
  if (!insertError) return { ok: true }

  const { error: cleanupError } = await files.remove([storagePath])
  if (cleanupError) console.error('[document signature] cleanup failed', cleanupError.message)
  return { ok: false, error: SIGNATURE_SAVE_FAILED }
}
