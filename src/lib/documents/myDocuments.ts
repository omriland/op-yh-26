import { supabase } from '../supabase'
import { userMustSignDocument, type DocumentAudienceKind } from './documentAudience'
import type { DocumentKind } from './documentsDashboard'

/** A published item the member is asked to sign, with their own signing time. */
export type MyDocument = {
  id: string
  name: string
  kind: DocumentKind
  storage_path: string | null
  body_text: string | null
  is_mandatory: boolean
  due_date: string | null
  audience_kind: DocumentAudienceKind
  signed_at: string | null
}

async function fetchPublishedDocuments(): Promise<Omit<MyDocument, 'signed_at'>[]> {
  const { data, error } = await supabase
    .from('documents')
    .select('id, name, kind, storage_path, body_text, is_mandatory, due_date, audience_kind')
    .eq('is_published', true)
    .order('published_at', { ascending: false })
  if (error) throw new Error(error.message)
  return (data ?? []) as Omit<MyDocument, 'signed_at'>[]
}

async function fetchChosenDocumentIds(userId: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('document_audience')
    .select('document_id')
    .eq('user_id', userId)
  if (error) throw new Error(error.message)
  return new Set((data ?? []).map((row) => row.document_id as string))
}

async function fetchOwnSigningTimes(userId: string): Promise<Map<string, string>> {
  const { data, error } = await supabase
    .from('document_signatures')
    .select('document_id, signed_at')
    .eq('user_id', userId)
  if (error) throw new Error(error.message)
  return new Map((data ?? []).map((row) => [row.document_id as string, row.signed_at as string]))
}

/**
 * The member's own list, unsigned items first. Admins can read every document and
 * signature, so both are narrowed here to what concerns this member.
 */
export async function loadMyDocuments(userId: string): Promise<MyDocument[]> {
  const [documents, chosenIds, signingTimes] = await Promise.all([
    fetchPublishedDocuments(),
    fetchChosenDocumentIds(userId),
    fetchOwnSigningTimes(userId),
  ])
  return documents
    .filter((document) =>
      userMustSignDocument(document, userId, chosenIds.has(document.id) ? [userId] : []),
    )
    .map((document) => ({ ...document, signed_at: signingTimes.get(document.id) ?? null }))
    .sort((first, second) => Number(Boolean(first.signed_at)) - Number(Boolean(second.signed_at)))
}
