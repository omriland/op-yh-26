import { supabase } from './supabase'

export const PERSONAL_FILE_NOTE_MAX_LENGTH = 5000

export type PersonalFileNote = {
  id: string
  body: string
  created_at: string
  created_by: string | null
  author_name: string | null
  updated_at: string | null
  updated_by: string | null
  editor_name: string | null
  label_ids: string[]
}

export type PersonalFileLabel = {
  id: string
  key: string
  name_he: string
  sort_order: number
  active: boolean
}

export type PersonalFileNoteDraft = {
  noteId: string | null
  subjectId: string
  body: string
  labelIds: string[]
}

export type SavePersonalFileNoteArgs = {
  p_note_id: string | null
  p_subject_id: string
  p_body: string
  p_label_ids: string[]
}

export async function fetchCanManagePersonalFiles(): Promise<boolean> {
  const { data, error } = await supabase.rpc('can_manage_personal_files')
  if (error) throw new Error(error.message)
  return data === true
}

export async function fetchPersonalFileNotes(subjectId: string): Promise<PersonalFileNote[]> {
  const { data, error } = await supabase.rpc('list_personal_file_notes', {
    p_subject_id: subjectId,
  })
  if (error) throw new Error(error.message)
  return (data ?? []) as PersonalFileNote[]
}

export type PersonalFileSubject = {
  id: string
  full_name: string
  callsign: string | null
}

/** Returns null when no such volunteer exists. Deactivated volunteers are included. */
export async function fetchPersonalFileSubject(
  subjectId: string,
): Promise<PersonalFileSubject | null> {
  const { data, error } = await supabase.rpc('get_personal_file_subject', {
    p_subject_id: subjectId,
  })
  if (error) throw new Error(error.message)
  const rows = (data ?? []) as PersonalFileSubject[]
  return rows[0] ?? null
}

export async function fetchPersonalFileLabels(): Promise<PersonalFileLabel[]> {
  const { data, error } = await supabase
    .from('personal_file_labels')
    .select('id, key, name_he, sort_order, active')
    .order('sort_order', { ascending: true })
  if (error) throw new Error(error.message)
  return (data ?? []) as PersonalFileLabel[]
}

export function toSaveNoteArgs(draft: PersonalFileNoteDraft): SavePersonalFileNoteArgs {
  return {
    p_note_id: draft.noteId,
    p_subject_id: draft.subjectId,
    p_body: draft.body,
    p_label_ids: draft.labelIds,
  }
}

/** Returns the id of the saved note. */
export async function savePersonalFileNote(draft: PersonalFileNoteDraft): Promise<string> {
  const { data, error } = await supabase.rpc('save_personal_file_note', toSaveNoteArgs(draft))
  if (error) throw new Error(error.message)
  return data as string
}

export async function deletePersonalFileNote(noteId: string): Promise<void> {
  const { data, error } = await supabase
    .from('personal_file_notes')
    .delete()
    .eq('id', noteId)
    .select('id')
  if (error) throw new Error(error.message)
  if (!data || data.length === 0) throw new Error('ההערה לא נמחקה')
}

export function toggleLabelId(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((current) => current !== id) : [...ids, id]
}

/** Active labels, plus a retired label already stored on this note, in display order. */
export function checkboxLabels(
  labels: readonly PersonalFileLabel[],
  keptIds: readonly string[],
): PersonalFileLabel[] {
  const kept = new Set(keptIds)
  return labels
    .filter((label) => label.active || kept.has(label.id))
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order || a.key.localeCompare(b.key))
}

export function isNoteEdited(note: Pick<PersonalFileNote, 'updated_at'>): boolean {
  return note.updated_at !== null
}

/** Returns a Hebrew error message, or null when the body can be saved. */
export function validateNoteBody(body: string): string | null {
  const trimmedLength = [...body.trim()].length
  if (trimmedLength === 0) return 'יש לכתוב הערה'
  if (trimmedLength > PERSONAL_FILE_NOTE_MAX_LENGTH) {
    return `ההערה ארוכה מדי (עד ${PERSONAL_FILE_NOTE_MAX_LENGTH} תווים)`
  }
  return null
}
