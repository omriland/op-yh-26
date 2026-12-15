import { addDays, addMonths } from "./volunteerAvailabilityPlan.ts";

export const VOLUNTEER_SYSTEM_BASE_URL = "https://yhpz.website/api.php";

export type OutsideVolunteer = {
  id: string;
  callsign: string;
  oldCallsigns: string[];
  status: string;
  phone: string;
  shiftsOnly: boolean;
};

export type OutsideAbsence = {
  id: string;
  callsign: string;
  from: string;
  to: string;
};

export type EnvelopeResult = { ok: true; data: unknown } | { ok: false; error: string };
export type ParsedVolunteers =
  | { ok: true; volunteers: OutsideVolunteer[]; skippedCount: number }
  | { ok: false; error: string };
export type ParsedAbsences =
  | { ok: true; absences: OutsideAbsence[]; skippedCount: number; skippedWithCallsignCount: number }
  | { ok: false; error: string };

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function trimmedText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isRealIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function parseEnvelope(body: unknown): EnvelopeResult {
  if (!isRecord(body) || typeof body.ok !== "boolean") {
    return { ok: false, error: "bad envelope" };
  }
  if (!body.ok) {
    return { ok: false, error: typeof body.error === "string" ? body.error : "api error" };
  }
  return { ok: true, data: body.data };
}

function parseVolunteer(record: unknown): OutsideVolunteer | null {
  if (!isRecord(record)) return null;
  const callsign = trimmedText(record.callsign);
  if (callsign === "") return null;
  const oldCallsigns = Array.isArray(record.old_callsigns)
    ? record.old_callsigns.map(trimmedText).filter((oldCallsign) => oldCallsign !== "")
    : [];
  return {
    id: String(record.id ?? ""),
    callsign,
    oldCallsigns,
    status: trimmedText(record.status),
    phone: trimmedText(record.phone),
    shiftsOnly: record.shifts_only === true,
  };
}

export function parseVolunteers(data: unknown): ParsedVolunteers {
  if (!Array.isArray(data)) return { ok: false, error: "volunteers data is not a list" };
  const volunteers: OutsideVolunteer[] = [];
  for (const record of data) {
    const volunteer = parseVolunteer(record);
    if (volunteer) volunteers.push(volunteer);
  }
  return { ok: true, volunteers, skippedCount: data.length - volunteers.length };
}

/** A skipped record with no callsign cannot belong to any profile; one with a callsign might. */
function hasCallsign(record: unknown): boolean {
  return isRecord(record) && trimmedText(record.callsign) !== "";
}

function parseAbsence(record: unknown): OutsideAbsence | null {
  if (!isRecord(record)) return null;
  const callsign = trimmedText(record.callsign);
  if (callsign === "" || record.id === undefined || record.id === null) return null;
  if (!isRealIsoDate(record.from) || !isRealIsoDate(record.to)) return null;
  if (record.to < record.from) return null;
  return { id: String(record.id), callsign, from: record.from, to: record.to };
}

export function parseAbsences(data: unknown): ParsedAbsences {
  if (!Array.isArray(data)) return { ok: false, error: "absences data is not a list" };
  const absences: OutsideAbsence[] = [];
  let skippedWithCallsignCount = 0;
  for (const record of data) {
    const absence = parseAbsence(record);
    if (absence) absences.push(absence);
    else if (hasCallsign(record)) skippedWithCallsignCount += 1;
  }
  return { ok: true, absences, skippedCount: data.length - absences.length, skippedWithCallsignCount };
}

/** One request covers 7 days back to 6 months ahead. */
export function absenceWindow(today: string): { from: string; to: string } {
  return { from: addDays(today, -7), to: addMonths(today, 6) };
}
