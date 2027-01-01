import { fetchUnitContacts, type UnitContact } from '../contacts'
import { supabase } from '../supabase'

/** Long enough for one round of typing, short enough to pick up a changed phone. */
const KEEP_MS = 60_000

let kept: { loadedAt: number; contacts: Promise<UnitContact[]> } | null = null
let listensToAuth = false

function forgetOnAuthChange() {
  if (listensToAuth) return
  listensToAuth = true
  // The next person on this device must not see the contacts of the one before.
  supabase.auth.onAuthStateChange(() => {
    kept = null
  })
}

/** The unit's contacts for the search, read once per round of typing. Never rejects: without them the search still works. */
export function searchContacts(now = Date.now()): Promise<UnitContact[]> {
  forgetOnAuthChange()
  if (kept && now - kept.loadedAt < KEEP_MS) return kept.contacts
  const contacts = fetchUnitContacts().catch(() => {
    if (kept?.contacts === contacts) kept = null
    return [] as UnitContact[]
  })
  kept = { loadedAt: now, contacts }
  return contacts
}
