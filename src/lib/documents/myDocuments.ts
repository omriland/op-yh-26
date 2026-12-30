import { supabase } from '../supabase'
import { userMustSignDocument, type DocumentAudienceKind } from './documentAudience'
import type { DocumentKind } from './documentsDashboard'

/** The member's own signature of an item; every field is null until they sign. */
type OwnSignature = {
  signed_at: string | null
  signature_kind: 'drawn' | 'typed' | null
  signature_text: string | null
  signature_storage_path: string | null
}

const NOT_SIGNED: OwnSignature = {
  signed_at: null,
  signature_kind: null,
  signature_text: null,
  signature_storage_path: null,
}

/** A published item the member is asked to sign, with their own signature. */
export type MyDocument = OwnSignature & {
  id: string
  name: string
  kind: DocumentKind
  storage_path: string | null
  body_text: string | null
  is_mandatory: boolean
  due_date: string | null
  audience_kind: DocumentAudienceKind
}

type PublishedDocument = Omit<MyDocument, keyof OwnSignature>

async function fetchPublishedDocuments(): Promise<PublishedDocument[]> {
  const { data, error } = await supabase
    .from('documents')
    .select('id, name, kind, storage_path, body_text, is_mandatory, due_date, audience_kind')
    .eq('is_published', true)
    .order('published_at', { ascending: false })
  if (error) throw new Error(error.message)
  return (data ?? []) as PublishedDocument[]
}

async function fetchChosenDocumentIds(userId: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('document_audience')
    .select('document_id')
    .eq('user_id', userId)
  if (error) throw new Error(error.message)
  return new Set((data ?? []).map((row) => row.document_id as string))
}

async function fetchOwnSignatures(userId: string): Promise<Map<string, OwnSignature>> {
  const { data, error } = await supabase
    .from('document_signatures')
    .select('document_id, signed_at, signature_kind, signature_text, signature_storage_path')
    .eq('user_id', userId)
  if (error) throw new Error(error.message)
  const rows = (data ?? []) as (OwnSignature & { document_id: string })[]
  return new Map(rows.map(({ document_id, ...signature }) => [document_id, signature]))
}

/**
 * The member's own list, unsigned items first. Admins can read every document and
 * signature, so both are narrowed here to what concerns this member.
 */
export async function loadMyDocuments(userId: string): Promise<MyDocument[]> {
  const [documents, chosenIds, signatures] = await Promise.all([
    fetchPublishedDocuments(),
    fetchChosenDocumentIds(userId),
    fetchOwnSignatures(userId),
  ])
  return documents
    .filter((document) =>
      userMustSignDocument(document, userId, chosenIds.has(document.id) ? [userId] : []),
    )
    .map((document) => ({ ...document, ...(signatures.get(document.id) ?? NOT_SIGNED) }))
    .sort((first, second) => Number(Boolean(first.signed_at)) - Number(Boolean(second.signed_at)))
}
