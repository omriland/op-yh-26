export const FOREIGN_EVENT_EDIT_BODY = 'כל שינוי שתבצע יתועד ויישמר במערכת'
export const FOREIGN_EVENT_EDIT_CONFIRM = 'עריכה'
export const FOREIGN_EVENT_EDIT_CANCEL = 'ביטול'
export const FOREIGN_EVENT_EDIT_LEAD_FALLBACK = 'אחמ״ש אחר'

export function isForeignShiftLeadEvent(input: {
  viewerId: string | undefined | null
  shiftLeadId: string | undefined | null
}): boolean {
  const viewerId = input.viewerId?.trim() ?? ''
  const shiftLeadId = input.shiftLeadId?.trim() ?? ''
  return Boolean(viewerId && shiftLeadId && viewerId !== shiftLeadId)
}

/**
 * The אחמ״ש the foreign-edit prompt is about.
 * A new event still belongs to the person who opened it after they pick
 * someone else as אחמ״ש ראשי. A saved event belongs to the main already
 * stored, not to a main chosen in this visit and not saved yet.
 */
export function shiftLeadIdForForeignEdit(input: {
  viewerId?: string | null
  savedShiftLeadId?: string | null
}): string {
  const saved = input.savedShiftLeadId?.trim() ?? ''
  if (saved) return saved
  return input.viewerId?.trim() ?? ''
}

export function foreignEventEditLeadName(lead: {
  full_name?: string | null
  callsign?: string | null
}): string {
  const name = lead.full_name?.trim() ?? ''
  if (name) return name
  const callsign = lead.callsign?.trim() ?? ''
  return callsign || FOREIGN_EVENT_EDIT_LEAD_FALLBACK
}

export function foreignEventEditTitle(leadName: string): string {
  return `האם אתה בטוח שברצונך לערוך אירוע שהוזן על ידי ${leadName}?`
}
