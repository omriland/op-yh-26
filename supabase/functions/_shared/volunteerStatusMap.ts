export type OutsideStatusResult =
  | { kind: "set"; status: string }
  | { kind: "ignored" }
  | { kind: "keep"; unknownValue: string };

/** Records the sync skips: not linked, no status change, no availability change. */
const IGNORED_STATUSES = new Set(["טכני", "עזב/פרש"]);
const INDEPENDENT_STATUS = "עצמאי";

const FIXED_STATUS_MAP: Record<string, string> = {
  "חניכה בסיסית": "basic_training",
  "חניכה טלפונית": "phone_training",
  "חניכה ברכב פרטי": "personal_vehicle_training",
  "לא פעיל זמנית": "temporarily_inactive",
};

/**
 * Maps a status of the volunteer system to a Yahpaz volunteer_status.
 * Only an independent volunteer can become shifts_only; training values win.
 */
export function mapOutsideStatus(outsideStatus: string, shiftsOnly: boolean): OutsideStatusResult {
  const status = outsideStatus.trim();
  if (IGNORED_STATUSES.has(status)) return { kind: "ignored" };
  if (status === INDEPENDENT_STATUS) {
    return { kind: "set", status: shiftsOnly ? "shifts_only" : "active_volunteer" };
  }
  const fixedStatus = FIXED_STATUS_MAP[status];
  if (fixedStatus) return { kind: "set", status: fixedStatus };
  return { kind: "keep", unknownValue: status };
}
