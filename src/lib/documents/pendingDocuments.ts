import { supabase } from '../supabase'
import type { DocumentKind } from './documentsDashboard'

/** A published mandatory item the member still has to sign. */
export type PendingDocument = {
  id: string
  name: string
  kind: DocumentKind
  storage_path: string | null
  body_text: string | null
  due_date: string | null
}

/** A list that could not be loaded never locks the member out. */
export function shouldBlockForDocuments(pending: PendingDocument[] | null): boolean {
  return pending !== null && pending.length > 0
}

/** Null when it cannot be told. */
async function fetchIsViewAsSession(): Promise<boolean | null> {
  const { data, error } = await supabase.rpc('is_document_signing_view_as_caller')
  if (error) {
    console.error('[pending documents] view-as check failed', error.message)
    return null
  }
  return data === true
}

async function fetchPendingMandatoryDocuments(): Promise<PendingDocument[] | null> {
  const { data, error } = await supabase.rpc('pending_mandatory_documents')
  if (error) {
    console.error('[pending documents] load failed', error.message)
    return null
  }
  return (data ?? []) as PendingDocument[]
}

/**
 * What the member has to sign now, or null when it is unknown. A "view as" session
 * gets an empty list: it cannot sign for the member, so it must not be held.
 */
export async function loadPendingDocuments(): Promise<PendingDocument[] | null> {
  const [isViewAs, pending] = await Promise.all([
    fetchIsViewAsSession(),
    fetchPendingMandatoryDocuments(),
  ])
  if (isViewAs === null) return null
  return isViewAs ? [] : pending
}
