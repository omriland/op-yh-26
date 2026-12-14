import type { SecondaryLead, ShiftLeadCandidate } from './eventShiftLeads'
import { supabase } from './supabase'

export type LeadSelfAssignMode = 'none' | 'secondary-leaves' | 'main-promote' | 'main-pick'

export function leadSelfAssignMode(input: {
  viewerId: string
  mainLeadId: string
  secondaryLeadIds: readonly string[]
}): LeadSelfAssignMode {
  if (!input.viewerId) return 'none'
  if (input.secondaryLeadIds.includes(input.viewerId)) return 'secondary-leaves'
  if (input.viewerId !== input.mainLeadId) return 'none'
  return input.secondaryLeadIds.length > 0 ? 'main-promote' : 'main-pick'
}

function sortedByAddedAt(secondaries: readonly SecondaryLead[]): SecondaryLead[] {
  return [...secondaries].sort((a, b) => (a.added_at ?? '').localeCompare(b.added_at ?? ''))
}

/** Secondaries first (earliest added first), then the other shift leads by name. */
export function newMainCandidates(input: {
  viewerId: string
  secondaries: readonly SecondaryLead[]
  shiftLeads: readonly ShiftLeadCandidate[]
  responderIds: readonly string[]
}): ShiftLeadCandidate[] {
  const blocked = new Set([input.viewerId, ...input.responderIds])
  const fromSecondaries = sortedByAddedAt(input.secondaries)
    .filter((row) => !blocked.has(row.user_id))
    .map((row) => ({ id: row.user_id, full_name: row.full_name, callsign: row.callsign }))
  const listed = new Set(fromSecondaries.map((person) => person.id))
  const fromShiftLeads = input.shiftLeads
    .filter((person) => !blocked.has(person.id) && !listed.has(person.id))
    .sort((a, b) => a.full_name.localeCompare(b.full_name, 'he'))
  return [...fromSecondaries, ...fromShiftLeads]
}

export function defaultNewMainId(secondaries: readonly SecondaryLead[]): string | null {
  return sortedByAddedAt(secondaries)[0]?.user_id ?? null
}

export function canConfirmLeadSelfAssign(input: {
  mode: LeadSelfAssignMode
  chosenId: string | null
  candidates: readonly ShiftLeadCandidate[]
}): boolean {
  if (input.mode === 'secondary-leaves') return true
  if (input.mode === 'none') return false
  return input.candidates.some((person) => person.id === input.chosenId)
}

/** True for a lead of the event other than the viewer: they cannot be picked as a responder. */
export function isOtherLeadInResponderPicker(input: {
  viewerId: string
  mainLeadId: string
  secondaryLeadIds: readonly string[]
  personId: string
}): boolean {
  if (input.personId === input.viewerId) return false
  return input.personId === input.mainLeadId || input.secondaryLeadIds.includes(input.personId)
}

export async function runLeadSelfAssign(
  eventId: string,
  newMainId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await supabase.rpc('lead_self_assign_as_responder', {
    p_event_id: eventId,
    p_new_main_id: newMainId,
  })
  if (error) return { ok: false, error: leadSelfAssignErrorText(error.message) }
  return { ok: true }
}

export const LEAD_SELF_ASSIGN_FAILED = 'לא הצלחנו לשבץ אותך ככונן. נסו שוב.'

/** The database's own refusals are Hebrew and shown as is; anything else gets the generic text. */
export function leadSelfAssignErrorText(message: string): string {
  return /[\u0590-\u05FF]/.test(message) ? message : LEAD_SELF_ASSIGN_FAILED
}

export const SHIFT_EVENT_SELF_ASSIGN_MESSAGE = 'אי אפשר להשתבץ ככונן באירוע שנוצר ממשמרת.'

export async function fetchEventIsShiftBorn(eventId: string): Promise<boolean> {
  const { data, error } = await supabase.from('events').select('origin').eq('id', eventId).maybeSingle()
  if (error) return false
  return data?.origin === 'shift'
}
