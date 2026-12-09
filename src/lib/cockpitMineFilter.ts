import { mapSecondaryLeadRows, viewerIsEventLead } from './eventShiftLeads'

export const COCKPIT_MINE_ONLY_STORAGE_KEY = 'yahpaz:cockpit_mine_only'

type CockpitLeadFields = {
  shift_lead_id: string | null
  secondary_leads?: unknown
}

export function isMyCockpitEvent(event: CockpitLeadFields, viewerId: string | undefined): boolean {
  return viewerIsEventLead({
    viewerId,
    shiftLeadId: event.shift_lead_id,
    secondaryLeadIds: mapSecondaryLeadRows(event.secondary_leads).map((row) => row.user_id),
  })
}

export function visibleCockpitReel<Row extends CockpitLeadFields>(
  reel: readonly Row[],
  viewerId: string | undefined,
  mineOnly: boolean,
): Row[] {
  if (!mineOnly) return [...reel]
  return reel.filter((row) => isMyCockpitEvent(row, viewerId))
}

export function selectionWithinVisible(
  visibleIds: readonly string[],
  selectedId: string | undefined,
): string | undefined {
  if (selectedId && visibleIds.includes(selectedId)) return selectedId
  return visibleIds[0]
}

function mineOnlyKey(userId: string | undefined): string {
  return userId ? `${COCKPIT_MINE_ONLY_STORAGE_KEY}:${userId}` : COCKPIT_MINE_ONLY_STORAGE_KEY
}

function localStore(storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage
  return typeof localStorage === 'undefined' ? null : localStorage
}

export function readCockpitMineOnly(storage?: Storage | null, userId?: string): boolean {
  try {
    return localStore(storage)?.getItem(mineOnlyKey(userId)) === '1'
  } catch {
    return false
  }
}

export function writeCockpitMineOnly(
  on: boolean,
  storage?: Storage | null,
  userId?: string,
): void {
  try {
    const store = localStore(storage)
    if (!store) return
    if (on) store.setItem(mineOnlyKey(userId), '1')
    else store.removeItem(mineOnlyKey(userId))
  } catch {
    // localStorage can throw in private mode
  }
}
