export type RunCounts = { volunteerCount: number; absenceCount: number };
export type LastGoodCounts = { volunteerCount: number | null; absenceCount: number | null };
export type SafetyResult = { ok: true } | { ok: false; reason: string };

export type AlertState = {
  consecutiveFailures: number;
  lastGoodAt: string | null;
  alertOpen: boolean;
  runWasGood: boolean;
};

const SUSPICIOUS_CAP_COUNTS = [100, 500, 1000];
const MIN_LAST_GOOD_ABSENCES_FOR_CHECK = 10;
const FAILURES_BEFORE_ALERT = 2;
// One hour of five-minute runs that failed the count check. A real drop in counts is then accepted
// as the new normal. Outages and other failures do not count, so a partial first answer after an
// outage is still held back.
const COUNT_DROP_FAILURES_BEFORE_ACCEPTING_LOWER_COUNTS = 12;
const STALE_AFTER_MINUTES = 60;

function isBelowHalf(count: number, lastGood: number | null): boolean {
  return lastGood !== null && count < lastGood / 2;
}

function failure(reason: string): SafetyResult {
  return { ok: false, reason };
}

/**
 * Decides whether the fetched data is safe to write. The drop-below-half checks stop
 * applying after a long run of failed count checks, so a real drop cannot block the sync for good.
 */
export function checkRunSafety(
  counts: RunCounts,
  lastGood: LastGoodCounts,
  consecutiveCountDropFailures = 0,
): SafetyResult {
  if (SUSPICIOUS_CAP_COUNTS.includes(counts.volunteerCount)) {
    return failure(`volunteer count ${counts.volunteerCount} looks like a hidden cap`);
  }
  if (SUSPICIOUS_CAP_COUNTS.includes(counts.absenceCount)) {
    return failure(`absence count ${counts.absenceCount} looks like a hidden cap`);
  }
  if (consecutiveCountDropFailures >= COUNT_DROP_FAILURES_BEFORE_ACCEPTING_LOWER_COUNTS && counts.volunteerCount > 0) {
    return { ok: true };
  }
  if (isBelowHalf(counts.volunteerCount, lastGood.volunteerCount)) {
    return failure(`volunteer count ${counts.volunteerCount} is below half of ${lastGood.volunteerCount}`);
  }
  const absenceCheckApplies =
    lastGood.absenceCount !== null && lastGood.absenceCount >= MIN_LAST_GOOD_ABSENCES_FOR_CHECK;
  if (absenceCheckApplies && isBelowHalf(counts.absenceCount, lastGood.absenceCount)) {
    return failure(`absence count ${counts.absenceCount} is below half of ${lastGood.absenceCount}`);
  }
  return { ok: true };
}

function isStale(lastGoodAt: string | null, now: Date): boolean {
  if (lastGoodAt === null) return false;
  const ageMinutes = (now.getTime() - new Date(lastGoodAt).getTime()) / 60_000;
  return ageMinutes > STALE_AFTER_MINUTES;
}

/** Alerts once per incident, and sends one recovery when a good run closes it. */
export function shouldAlert(state: AlertState, now: Date): "alert" | "recover" | "none" {
  if (state.runWasGood) return state.alertOpen ? "recover" : "none";
  if (state.alertOpen) return "none";
  if (state.consecutiveFailures >= FAILURES_BEFORE_ALERT) return "alert";
  if (isStale(state.lastGoodAt, now)) return "alert";
  return "none";
}

export type FailureAlertInput = {
  /** What failed: "volunteers", "absences", "database", "safety_check" and so on. */
  endpoint: string;
  reason: string;
  consecutiveFailures: number;
  lastGoodAt: string | null;
};

/** The alert text for the developer: what failed, why, how many runs in a row, last good run. No personal data. */
export function failureAlertText(input: FailureAlertInput): string {
  const lastGood = input.lastGoodAt === null
    ? "עדיין לא הייתה ריצה תקינה"
    : new Date(input.lastGoodAt).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem" });
  return [
    `הסנכרון מול מערכת המתנדבים נכשל ${input.consecutiveFailures} ריצות ברצף.`,
    `מה נכשל: ${input.endpoint}.`,
    `סיבה: ${input.reason}.`,
    `הריצה התקינה האחרונה: ${lastGood}.`,
  ].join(" ");
}

export function unknownStatusesToAlert(found: string[], alreadyAlerted: string[]): string[] {
  const fresh = found.filter((value) => !alreadyAlerted.includes(value));
  return [...new Set(fresh)];
}
