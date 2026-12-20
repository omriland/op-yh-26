/** Mirrors the database: the crew window is open while now is before crew_reopened_until. */
export function reopenWindowOpen(
  reopenedUntil: string | null | undefined,
  now: Date,
): boolean {
  if (!reopenedUntil) return false
  return now.getTime() < new Date(reopenedUntil).getTime()
}
