import { effectiveAvailability } from './availability'
import { formatDate } from './format'

export type SourceProfile = {
  volunteer_system_callsign: string | null
  availability: 'available' | 'unavailable'
  available_from: string | null
  availability_override_at: string | null
}

export type OwnAbsence = {
  id: string
  starts_on: string
  ends_on: string
}

function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

function mergeTouchingAbsences(absences: OwnAbsence[]): OwnAbsence[] {
  const sorted = [...absences].sort((a, b) => a.starts_on.localeCompare(b.starts_on))
  const merged: OwnAbsence[] = []
  for (const absence of sorted) {
    const last = merged[merged.length - 1]
    if (last && absence.starts_on <= addDays(last.ends_on, 1)) {
      if (absence.ends_on > last.ends_on) last.ends_on = absence.ends_on
    } else {
      merged.push({ ...absence })
    }
  }
  return merged
}

/** The absence covering today, with back-to-back and overlapping absences joined into one. */
export function absenceCoveringToday(absences: OwnAbsence[], today: string): OwnAbsence | null {
  const covering = mergeTouchingAbsences(absences).find(
    (absence) => absence.starts_on <= today && today <= absence.ends_on,
  )
  return covering ?? null
}

/** Latest end among the absences that cover today, each taken on its own (not joined). */
function latestCoveringAbsenceEnd(absences: OwnAbsence[], today: string): string | null {
  const coveringEnds = absences
    .filter((absence) => absence.starts_on <= today && today <= absence.ends_on)
    .map((absence) => absence.ends_on)
  if (coveringEnds.length === 0) return null
  return coveringEnds.sort().reverse()[0]
}

/** The last day the manual change holds: an absence it was set under, or its own return date. */
function manualChangeEnd(profile: SourceProfile, absences: OwnAbsence[], today: string): string | null {
  const absenceEnd = latestCoveringAbsenceEnd(absences, today)
  const hasRunningReturnDate =
    effectiveAvailability(profile.availability, profile.available_from, today) === 'unavailable' &&
    profile.available_from !== null
  const returnDateEnd = hasRunningReturnDate ? addDays(profile.available_from as string, -1) : null
  if (absenceEnd && returnDateEnd) return absenceEnd > returnDateEnd ? absenceEnd : returnDateEnd
  return absenceEnd ?? returnDateEnd
}

function manualChangeLine(profile: SourceProfile, absences: OwnAbsence[], today: string): string {
  const end = manualChangeEnd(profile, absences, today)
  return end ? `שינוי ידני, עד ${formatDate(end)}` : 'שינוי ידני'
}

export function describeAvailabilitySource(
  profile: SourceProfile,
  absences: OwnAbsence[],
  today: string,
): string | null {
  if (!profile.volunteer_system_callsign) return null
  if (profile.availability_override_at) return manualChangeLine(profile, absences, today)
  const isUnavailableNow =
    effectiveAvailability(profile.availability, profile.available_from, today) === 'unavailable'
  if (isUnavailableNow && profile.available_from) {
    return `לא זמין לפי מערכת המתנדבים עד ${formatDate(addDays(profile.available_from, -1))}`
  }
  return 'לפי מערכת המתנדבים'
}

export function onlyThisAbsenceNote(absences: OwnAbsence[], today: string): string | null {
  const covering = absenceCoveringToday(absences, today)
  if (!covering) return null
  return `השינוי יחול רק על ההיעדרות הנוכחית (עד ${formatDate(covering.ends_on)}). אחר כך הזמינות תחזור להתעדכן ממערכת המתנדבים.`
}
