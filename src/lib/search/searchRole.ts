import type { SmartSearchFilter } from '../../../supabase/functions/_shared/smartSearchFilter.ts'
import { hasConditions, isPeopleOnly } from '../../../supabase/functions/_shared/smartSearchFilter.ts'
import { asksAboutKm, conditionsWithoutKm } from './conditions'

/** What global search may show. Rows are scoped by RLS; this decides keys and groups. */
export type SearchRole = 'admin' | 'lead' | 'responder'

export function searchRoleFor(roles: readonly string[]): SearchRole {
  if (roles.includes('admin') || roles.includes('super_admin')) return 'admin'
  // shift_manager comes with shift_lead. Alone it has no unit screens, and app_search agrees.
  if (roles.includes('shift_lead')) return 'lead'
  return 'responder'
}

/** The destinations an empty search offers. The app drops those this person cannot open. */
export function searchShortcutsFor(role: SearchRole): { view: string; label: string }[] {
  if (role === 'responder') {
    return [
      { view: 'mine', label: 'האירועים שלי' },
      { view: 'my_shifts', label: 'המשמרות שלי' },
    ]
  }
  return [
    { view: 'events', label: 'אירועים' },
    { view: 'shifts', label: 'משמרות' },
    { view: 'users', label: 'משתמשים' },
  ]
}

/** The old-site archive is admins only; other roles see no trace of it. */
export function canUseArchive(role: SearchRole): boolean {
  return role === 'admin'
}

/** A search for a place of damage goes to the old site by itself: no other reports have it. */
export function startsInArchive(filter: SmartSearchFilter, role: SearchRole): boolean {
  return Boolean(filter.damage_location) && canExpandToArchive(filter, role)
}

/** Whether הרחבת החיפוש לאתר הישן can add anything: old reports hold no people and none of the conditions. */
export function canExpandToArchive(filter: SmartSearchFilter, role: SearchRole): boolean {
  return (
    canUseArchive(role) &&
    filter.source === 'new' &&
    filter.entity !== 'people' &&
    !isPeopleOnly(filter) &&
    !hasConditions(filter)
  )
}

export type DroppedKey = {
  key: 'volunteer_status' | 'no_shift' | 'km' | 'archive_conditions' | 'people_conditions' | 'damage_location' | 'archive'
  reason: string
}

export const DROPPED_REASONS: Record<DroppedKey['key'], string> = {
  volunteer_status: 'החיפוש לפי מעמד מתנדב זמין למנהלים ולאחמ״שים',
  no_shift: 'החיפוש לפי משמרות זמין למנהלים ולאחמ״שים',
  km: 'החיפוש לפי ק״מ זמין למנהלים ולאחמ״שים',
  archive_conditions: 'בארכיון אין את הפרטים האלה, ולכן התנאים הנוספים לא נכללו בחיפוש',
  people_conditions: 'התנאים הנוספים שייכים לאירועים, ולכן לא נכללו בחיפוש מתנדבים',
  damage_location: 'מיקום הנזק רשום רק באתר הישן, ולכן לא נכלל בחיפוש הזה',
  archive: 'באתר הישן אין את הפרטים האלה, ולכן החיפוש נעשה רק באתר החדש',
}

export const DROPPED_LABELS: Record<DroppedKey['key'], string> = {
  volunteer_status: 'מעמד מתנדב',
  no_shift: 'בלי משמרת',
  km: 'ק״מ',
  archive_conditions: 'תנאים נוספים',
  people_conditions: 'תנאים נוספים',
  damage_location: 'מיקום נזק',
  archive: 'האתר הישן',
}

/** The part of a search that nothing can answer together with the rest. */
function conditionClash(filter: SmartSearchFilter): 'archive_conditions' | 'people_conditions' | 'damage_location' | null {
  if (!hasConditions(filter)) return null
  if (filter.source === 'archive') return 'archive_conditions'
  if (isPeopleOnly(filter)) return 'people_conditions'
  return filter.damage_location ? 'damage_location' : null
}

/**
 * The filter this role may run, and the keys it lost. Archive keys go silently for
 * non-admins; people-only keys a responder cannot use come back as dropped, so the
 * chip can say why. The server applies the same rule again.
 */
export function filterForRole(
  filter: SmartSearchFilter,
  role: SearchRole,
): { filter: SmartSearchFilter; dropped: DroppedKey[] } {
  const next: SmartSearchFilter = { ...filter }
  const dropped: DroppedKey[] = []
  if (!canUseArchive(role)) {
    if (next.source === 'archive' || next.source === 'both') next.source = 'new'
    delete next.damage_location
    delete next.person_callsigns
  }
  if (role === 'responder') {
    if (next.volunteer_status) {
      dropped.push({ key: 'volunteer_status', reason: DROPPED_REASONS.volunteer_status })
      delete next.volunteer_status
    }
    if (next.no_shift_from || next.no_shift_to) {
      dropped.push({ key: 'no_shift', reason: DROPPED_REASONS.no_shift })
      delete next.no_shift_from
      delete next.no_shift_to
    }
    if (next.conditions?.some(asksAboutKm)) {
      dropped.push({ key: 'km', reason: DROPPED_REASONS.km })
      next.conditions = conditionsWithoutKm(next.conditions)
      if (next.conditions.length === 0) delete next.conditions
    }
  }
  // Only old reports say where the damage was.
  if (next.damage_location && next.source === 'new') {
    dropped.push({ key: 'damage_location', reason: DROPPED_REASONS.damage_location })
    delete next.damage_location
  }
  const clash = conditionClash(next)
  if (clash) {
    dropped.push({ key: clash, reason: DROPPED_REASONS[clash] })
    if (clash === 'damage_location') delete next.damage_location
    else delete next.conditions
  }
  if (next.source === 'both' && hasConditions(next)) {
    dropped.push({ key: 'archive', reason: DROPPED_REASONS.archive })
    next.source = 'new'
  }
  return { filter: next, dropped }
}
