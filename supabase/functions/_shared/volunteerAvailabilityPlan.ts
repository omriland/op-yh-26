export type DateInterval = { from: string; to: string };
export type IdentifiedAbsence = DateInterval & { id: string };
export type DesiredAvailability = {
  availability: "available" | "unavailable";
  availableFrom: string | null;
};
export type OverrideProfile = {
  availability: "available" | "unavailable";
  availableFrom: string | null;
  overrideAt: string | null;
  overrideAbsenceIds: string[] | null;
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function parseIsoDate(isoDate: string): Date {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function formatIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(isoDate: string, days: number): string {
  return formatIsoDate(new Date(parseIsoDate(isoDate).getTime() + days * MS_PER_DAY));
}

export function addMonths(isoDate: string, months: number): string {
  const start = parseIsoDate(isoDate);
  const targetFirstOfMonth = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + months, 1),
  );
  const lastDayOfTargetMonth = new Date(
    Date.UTC(targetFirstOfMonth.getUTCFullYear(), targetFirstOfMonth.getUTCMonth() + 1, 0),
  ).getUTCDate();
  targetFirstOfMonth.setUTCDate(Math.min(start.getUTCDate(), lastDayOfTargetMonth));
  return formatIsoDate(targetFirstOfMonth);
}

/** The calendar date in Israel at the given moment, as YYYY-MM-DD. */
export function jerusalemToday(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(now);
}

function coversDay(interval: DateInterval, day: string): boolean {
  return interval.from <= day && day <= interval.to;
}

/** Joins overlapping and back-to-back (next day) absences into single intervals. */
export function mergeAbsences(absences: DateInterval[]): DateInterval[] {
  const sorted = [...absences].sort((first, second) => first.from.localeCompare(second.from));
  const merged: DateInterval[] = [];
  for (const absence of sorted) {
    const last = merged[merged.length - 1];
    if (last && absence.from <= addDays(last.to, 1)) {
      if (absence.to > last.to) last.to = absence.to;
    } else {
      merged.push({ from: absence.from, to: absence.to });
    }
  }
  return merged;
}

export function desiredAvailability(intervals: DateInterval[], today: string): DesiredAvailability {
  const covering = intervals.find((interval) => coversDay(interval, today));
  if (!covering) return { availability: "available", availableFrom: null };
  return { availability: "unavailable", availableFrom: addDays(covering.to, 1) };
}

function isManualUnavailableStillRunning(profile: OverrideProfile, today: string): boolean {
  if (profile.availability !== "unavailable") return false;
  return profile.availableFrom === null || today < profile.availableFrom;
}

/**
 * A manual change holds while an absence it was set under still covers today,
 * or while its own "not available" value is still running.
 */
export function isOverrideActive(
  profile: OverrideProfile,
  absences: IdentifiedAbsence[],
  today: string,
): boolean {
  if (profile.overrideAt === null) return false;
  const tiedIds = profile.overrideAbsenceIds ?? [];
  const tiedAbsenceCoversToday = absences.some(
    (absence) => tiedIds.includes(absence.id) && coversDay(absence, today),
  );
  if (tiedAbsenceCoversToday) return true;
  return isManualUnavailableStillRunning(profile, today);
}
