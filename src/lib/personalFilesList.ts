import type { UnitContact } from './contacts'

/** Keeps volunteers whose name contains the query or whose callsign starts with it. */
export function filterVolunteersForPersonalFiles(
  contacts: readonly UnitContact[],
  query: string,
): UnitContact[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return [...contacts]
  return contacts.filter(
    (contact) =>
      contact.full_name.toLowerCase().includes(needle) ||
      contact.callsign.toLowerCase().startsWith(needle),
  )
}
