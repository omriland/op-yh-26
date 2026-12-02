import { policeEventIdForInput } from './format'
import { onSitePatrolForSave } from './onSitePatrol'
import {
  formatLeadPerson,
  reassignMainLeads,
  type LeadPerson,
  type SecondaryLead,
  type ShiftLeadCandidate,
} from './eventShiftLeads'
import type { ShiftBornFillDraft } from './shiftBornFill'

export type ShiftBornLeadOption = { value: string; label: string }

/**
 * Options for the אחמ״ש picker on the shift-born fill page: the same people and
 * the same "name · callsign" label as the regular event form. The event's current
 * lead is added when the list does not hold them, so the picker never shows blank.
 */
export function shiftBornLeadPickerOptions(
  candidates: readonly ShiftLeadCandidate[],
  currentLeadId: string,
  currentLead?: LeadPerson,
): ShiftBornLeadOption[] {
  const options = candidates.map((person) => ({
    value: person.id,
    label: formatLeadPerson(person),
  }))
  const currentId = currentLeadId.trim()
  const missingCurrent =
    currentId && currentLead && !candidates.some((person) => person.id === currentId)
  if (!missingCurrent) return options
  return [{ value: currentId, label: formatLeadPerson(currentLead) }, ...options]
}

/** The id to send to the server: null unless the participant picked someone else. */
export function shiftLeadIdToSave(
  chosenLeadId: string,
  savedLeadId: string | null | undefined,
): string | null {
  const chosen = chosenLeadId.trim()
  if (!chosen) return null
  if (chosen === (savedLeadId ?? '').trim()) return null
  return chosen
}

/**
 * What the lead rows look like after the participant picks a new main אחמ״ש.
 * Same rule as the regular form; the server applies it when the report is saved.
 */
export function changeShiftBornLead(input: {
  previousMainId: string
  previousMain: LeadPerson
  nextMainId: string
  secondaries: SecondaryLead[]
}): { mainId: string; secondaries: SecondaryLead[] } {
  return reassignMainLeads(input)
}

export type ShiftBornFillRpcParams = {
  p_event_id: string
  p_expected_updated_at: string
  p_police_event_id: string | null
  p_road_id: string | null
  p_location: string
  /** Trimmed text, or '' when the field is empty so a clear is stored. */
  p_on_site_patrol: string
  p_treatment_detail: string
  p_emergency_means: false
  p_treatment_notes: string
  p_treated: ShiftBornFillDraft['treated']
  p_complete: boolean
  p_plates: ShiftBornFillDraft['treated_plates']
  p_shift_lead_id?: string
  p_reopen?: true
}

export function buildShiftBornFillRpcParams(input: {
  eventId: string
  expectedUpdatedAt: string
  draft: ShiftBornFillDraft
  complete: boolean
  reopen?: boolean
  /** The lead the server holds now; the lead is sent only when the draft differs. */
  savedShiftLeadId?: string | null
}): ShiftBornFillRpcParams {
  const { draft } = input
  // Device copies saved before this field existed have no lead id. The key is left
  // out unless the lead changes, so an unchanged save also works on the old function.
  const leadId = shiftLeadIdToSave(draft.shift_lead_id ?? '', input.savedShiftLeadId)
  return {
    p_event_id: input.eventId,
    p_expected_updated_at: input.expectedUpdatedAt,
    p_police_event_id: policeEventIdForInput(draft.police_event_id) || null,
    p_road_id: draft.road_id.trim() || null,
    p_location: draft.location,
    p_on_site_patrol: onSitePatrolForSave(draft.on_site_patrol),
    p_treatment_detail: draft.treatment_detail,
    p_emergency_means: false,
    p_treatment_notes: draft.treatment_notes,
    p_treated: draft.treated,
    p_complete: input.complete,
    p_plates: draft.treated_plates,
    ...(leadId ? { p_shift_lead_id: leadId } : {}),
    ...(input.reopen ? { p_reopen: true as const } : {}),
  }
}

/**
 * After a teammate's save moved the lead, a picker this user never touched follows
 * the server's lead instead of putting the old one back on the next save.
 */
export function followServerLeadWhenUntouched(
  draft: ShiftBornFillDraft,
  previousServerLeadId: string,
  nextServerLeadId: string,
): ShiftBornFillDraft {
  if (draft.shift_lead_id !== previousServerLeadId) return draft
  return { ...draft, shift_lead_id: nextServerLeadId }
}
