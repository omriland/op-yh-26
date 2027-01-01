import type { SmartSearchFilter } from '../../../supabase/functions/_shared/smartSearchFilter.ts'
import { isPeopleOnly } from '../../../supabase/functions/_shared/smartSearchFilter.ts'
import type { UnitContact } from '../contacts'
import { searchQueryVariants } from '../searchQuery'
import type { PersonHit } from '../smartSearchApi'

/** One or two characters match only the start of a word, as app_search does. */
const SHORT_QUERY_CHARS = 2

const MATCH_RANK = { exact: 0, wordStart: 1, inside: 2, none: 3 } as const

type NamedPerson = { full_name: string; callsign: string }

function normalize(value: string): string {
  return value.toLowerCase().replace(/[״"׳']/g, '').replace(/\s+/g, ' ').trim()
}

function matchRankOfVariant(person: NamedPerson, query: string): number {
  const name = normalize(person.full_name)
  const callsign = normalize(person.callsign)
  const nameAndCallsign = ` ${name} ${callsign}`
  if (!query) return MATCH_RANK.none
  if (name === query || callsign === query) return MATCH_RANK.exact
  const words = query.split(' ')
  const startsWord = nameAndCallsign.includes(` ${words[0]}`)
  const isShort = query.length <= SHORT_QUERY_CHARS
  if (isShort) return startsWord ? MATCH_RANK.wordStart : MATCH_RANK.none
  if (!words.every((word) => nameAndCallsign.includes(word))) return MATCH_RANK.none
  return startsWord ? MATCH_RANK.wordStart : MATCH_RANK.inside
}

/** How well a name or או״ק fits the typed text, also when typed on the English keyboard layout. */
function matchRank(person: NamedPerson, text: string): number {
  return Math.min(MATCH_RANK.none, ...searchQueryVariants(text).map((variant) => matchRankOfVariant(person, normalize(variant))))
}

/** The words a filter looks people up by. */
export function peopleTextOf(filter: SmartSearchFilter): string {
  return filter.person ?? filter.text ?? ''
}

/**
 * The unit's contacts a filter asks for, by name or או״ק. A responder's search reads only
 * the people they shared an event or a shift with, while אנשי קשר lists the whole unit.
 */
export function contactsForFilter(contacts: readonly UnitContact[], filter: SmartSearchFilter): UnitContact[] {
  // Contacts hold no volunteer status and no shifts, so they cannot answer those.
  if (filter.entity === 'events' || filter.source === 'archive' || isPeopleOnly(filter)) return []
  const pickedIds = filter.person_ids ?? []
  if (pickedIds.length > 0) return contacts.filter((contact) => pickedIds.includes(contact.id))
  const text = peopleTextOf(filter)
  return contacts.filter((contact) => matchRank(contact, text) < MATCH_RANK.none)
}

function personFromContact(contact: UnitContact): PersonHit {
  return {
    id: contact.id,
    full_name: contact.full_name,
    callsign: contact.callsign,
    volunteer_status: null,
    phone: contact.phone,
  }
}

/** The people a search found, with their phones, and the matching contacts it did not return. Best match first. */
export function addContacts(
  people: readonly PersonHit[],
  contacts: readonly UnitContact[],
  matching: readonly UnitContact[],
  text: string,
): PersonHit[] {
  const contactById = new Map(contacts.map((contact) => [contact.id, contact]))
  const foundIds = new Set(people.map((person) => person.id))
  const withPhones = people.map((person) => {
    const contact = contactById.get(person.id)
    return contact ? { ...person, phone: contact.phone } : person
  })
  const added = matching.filter((contact) => !foundIds.has(contact.id)).map(personFromContact)
  return [...withPhones, ...added].sort((a, b) => matchRank(a, text) - matchRank(b, text))
}
