import { redactLogMessage } from "./datadogPrivacy.ts";

/** One structured JSON line per outside call and per run, so a Datadog monitor can match on `event`. */

export const API_CALL_EVENT = "volunteer_sync.api_call";
export const RUN_EVENT = "volunteer_sync.run";

const MAX_ERROR_LENGTH = 200;

export type LogLevel = "info" | "error";
export type CallTarget = "volunteer_system" | "resend" | "database";

export type ApiCallInput = {
  target: CallTarget;
  /** Stable name: "volunteers", "absences", "alert_email", "volunteer_sync_begin", ... */
  endpoint: string;
  ok: boolean;
  durationMs: number;
  httpStatus?: number | null;
  /** The outside system's own ok flag, when it answered with an envelope. */
  envelopeOk?: boolean | null;
  recordCount?: number | null;
  timedOut?: boolean;
  /** Counts a database call returned. Numbers only. */
  counts?: Record<string, unknown>;
  error?: string | null;
  /** Values that must never appear in the line, such as the API key. */
  secrets?: string[];
};

export type RunLogInput = {
  outcome: string;
  mode: string | null;
  counts: Record<string, unknown>;
  durationMs: number;
  consecutiveFailures?: number;
};

export type LogLine = { level: LogLevel; text: string };

export function sanitizeReason(raw: string, secrets: string[] = []): string {
  let text = raw;
  for (const secret of secrets) {
    if (secret.length >= 4) text = text.split(secret).join("[secret]");
  }
  text = redactLogMessage(text).replace(/\s+/g, " ").trim();
  return text.length > MAX_ERROR_LENGTH ? `${text.slice(0, MAX_ERROR_LENGTH)}...` : text;
}

function numbersOnly(counts: Record<string, unknown>): Record<string, number> {
  const kept: Record<string, number> = {};
  for (const [key, value] of Object.entries(counts)) {
    if (typeof value === "number" && Number.isFinite(value)) kept[key] = value;
  }
  return kept;
}

function cleanCounts(counts: Record<string, unknown>): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(counts)) {
    cleaned[key] = typeof value === "string" ? sanitizeReason(value) : value;
  }
  return cleaned;
}

export function apiCallLine(input: ApiCallInput): LogLine {
  const level: LogLevel = input.ok ? "info" : "error";
  const fields: Record<string, unknown> = {
    event: API_CALL_EVENT,
    level,
    target: input.target,
    endpoint: input.endpoint,
    ok: input.ok,
    durationMs: Math.round(input.durationMs),
    timedOut: input.timedOut === true,
  };
  if (input.httpStatus !== undefined) fields.httpStatus = input.httpStatus;
  if (input.envelopeOk !== undefined) fields.envelopeOk = input.envelopeOk;
  if (input.recordCount !== undefined) fields.recordCount = input.recordCount;
  if (input.counts) fields.counts = numbersOnly(input.counts);
  if (!input.ok) fields.error = sanitizeReason(input.error ?? "unknown error", input.secrets);
  return { level, text: JSON.stringify(fields) };
}

export function runLine(input: RunLogInput): LogLine {
  const level: LogLevel = input.outcome === "failed" ? "error" : "info";
  const fields: Record<string, unknown> = {
    event: RUN_EVENT,
    level,
    outcome: input.outcome,
    mode: input.mode,
    counts: cleanCounts(input.counts),
    durationMs: Math.round(input.durationMs),
  };
  if (input.consecutiveFailures !== undefined) fields.consecutiveFailures = input.consecutiveFailures;
  return { level, text: JSON.stringify(fields) };
}

/** Success goes to console.log (Datadog "info"), failure to console.error (Datadog "error"). */
export function writeLogLine(line: LogLine): void {
  if (line.level === "error") console.error(line.text);
  else console.log(line.text);
}
