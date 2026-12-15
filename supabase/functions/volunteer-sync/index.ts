import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { flushDatadogLogs, installDatadogLogs } from "../_shared/datadogLog.ts";
import { sendTransactionalEmail } from "../_shared/email.ts";
import { constantTimeEqual } from "../_shared/partnerCrypto.ts";
import { jerusalemToday } from "../_shared/volunteerAvailabilityPlan.ts";
import {
  checkRunSafety,
  failureAlertText,
  shouldAlert,
  unknownStatusesToAlert,
  type LastGoodCounts,
} from "../_shared/volunteerSyncGuards.ts";
import { apiCallLine, runLine, sanitizeReason, writeLogLine, type CallTarget } from "../_shared/volunteerSyncLog.ts";
import { buildSyncPlan, type PlanProfile, type SyncPlan } from "../_shared/volunteerSyncPlan.ts";
import {
  absenceWindow,
  parseAbsences,
  parseEnvelope,
  parseVolunteers,
  VOLUNTEER_SYSTEM_BASE_URL,
  type OutsideAbsence,
  type OutsideVolunteer,
} from "../_shared/volunteerSystemApi.ts";

installDatadogLogs("volunteer-sync");

const FETCH_TIMEOUT_MS = 20_000;
const PROFILE_PAGE_SIZE = 500;

type RunStart = {
  runId: string;
  mode: string;
  lastGoodAt: string | null;
  lastGoodCounts: LastGoodCounts;
  consecutiveFailures: number;
  consecutiveCountDropFailures: number;
};

type RunResult = {
  outcome: "skipped_locked" | "reported" | "applied" | "failed";
  counts: Record<string, unknown>;
  unknownStatuses: string[];
  consecutiveFailures?: number;
};

type AlertRow = { alert_open: boolean; alerted_unknown_statuses: string[] };

type AfterRunState = {
  consecutiveFailures: number;
  lastGoodAt: string | null;
  runWasGood: boolean;
};

class SyncFailure extends Error {
  constructor(message: string, readonly endpoint = "sync") {
    super(message);
  }
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function bearerToken(req: Request): string {
  const header = req.headers.get("Authorization") ?? "";
  return header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : "";
}

/** The cron proves itself with the `volunteer_sync_cron_auth` secret, which both sides read
 * from the database. The runtime service_role key still works, but rotating it leaves the
 * Vault copy unequal, so the cron cannot rely on it. */
async function callerIsAllowed(admin: SupabaseClient, req: Request, serviceKey: string): Promise<boolean> {
  const token = bearerToken(req);
  if (token === "") return false;
  if (constantTimeEqual(token, serviceKey)) return true;
  const { data } = await admin.from("volunteer_sync_cron_auth").select("secret").maybeSingle();
  const secret = typeof data?.secret === "string" ? data.secret : "";
  return secret !== "" && constantTimeEqual(token, secret);
}

function readRunStart(raw: Record<string, unknown>): RunStart {
  return {
    runId: String(raw.run_id),
    mode: String(raw.mode),
    lastGoodAt: typeof raw.last_good_at === "string" ? raw.last_good_at : null,
    lastGoodCounts: {
      volunteerCount: typeof raw.last_good_volunteer_count === "number" ? raw.last_good_volunteer_count : null,
      absenceCount: typeof raw.last_good_absence_count === "number" ? raw.last_good_absence_count : null,
    },
    consecutiveFailures: typeof raw.consecutive_failures === "number" ? raw.consecutive_failures : 0,
    consecutiveCountDropFailures:
      typeof raw.consecutive_count_drop_failures === "number" ? raw.consecutive_count_drop_failures : 0,
  };
}

function countsOf(data: unknown): Record<string, unknown> | undefined {
  if (typeof data === "number") return { value: data };
  return data && typeof data === "object" ? (data as Record<string, unknown>) : undefined;
}

/** Calls a database function and logs one api_call line for it. */
async function loggedRpc(admin: SupabaseClient, name: string, args?: Record<string, unknown>) {
  const startedAt = Date.now();
  const { data, error } = await admin.rpc(name, args);
  writeLogLine(apiCallLine({
    target: "database",
    endpoint: name,
    ok: !error,
    durationMs: Date.now() - startedAt,
    counts: countsOf(data),
    error: error?.message,
  }));
  return { data, error };
}

async function beginRun(admin: SupabaseClient): Promise<RunStart | null> {
  const { data, error } = await loggedRpc(admin, "volunteer_sync_begin");
  if (error) throw new Error("volunteer_sync_begin failed");
  return data ? readRunStart(data as Record<string, unknown>) : null;
}

type OutsideCallLog = {
  httpStatus: number | null;
  envelopeOk: boolean | null;
  recordCount: number | null;
  timedOut: boolean;
};

function logOutsideCall(endpoint: string, startedAt: number, seen: OutsideCallLog, error: string | null, apiKey: string) {
  writeLogLine(apiCallLine({
    target: "volunteer_system",
    endpoint,
    ok: error === null,
    durationMs: Date.now() - startedAt,
    ...seen,
    error,
    secrets: [apiKey],
  }));
}

async function fetchOutsideData(endpoint: string, subPath: string, apiKey: string): Promise<unknown> {
  const startedAt = Date.now();
  const seen: OutsideCallLog = { httpStatus: null, envelopeOk: null, recordCount: null, timedOut: false };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(`${VOLUNTEER_SYSTEM_BASE_URL}?action=public_api&${subPath}`, {
      headers: { "X-Api-Key": apiKey },
      signal: controller.signal,
    });
    seen.httpStatus = response.status;
    if (!response.ok) throw new SyncFailure(`volunteer system answered HTTP ${response.status}`, endpoint);
    const envelope = parseEnvelope(await response.json());
    seen.envelopeOk = envelope.ok;
    if (!envelope.ok) throw new SyncFailure(`volunteer system error: ${envelope.error}`, endpoint);
    seen.recordCount = Array.isArray(envelope.data) ? envelope.data.length : null;
    logOutsideCall(endpoint, startedAt, seen, null, apiKey);
    return envelope.data;
  } catch (error) {
    seen.timedOut = controller.signal.aborted;
    const failure = error instanceof SyncFailure
      ? error
      : new SyncFailure(seen.timedOut ? "volunteer system call timed out" : "volunteer system call failed", endpoint);
    logOutsideCall(endpoint, startedAt, seen, failure.message, apiKey);
    throw failure;
  } finally {
    clearTimeout(timer);
  }
}

type FetchedVolunteers = { volunteers: OutsideVolunteer[]; skippedCount: number };

async function fetchVolunteers(apiKey: string): Promise<FetchedVolunteers> {
  const parsed = parseVolunteers(await fetchOutsideData("volunteers", "sub=volunteers", apiKey));
  if (!parsed.ok) throw new SyncFailure(parsed.error, "volunteers");
  return { volunteers: parsed.volunteers, skippedCount: parsed.skippedCount };
}

/**
 * An unreadable record that names a callsign could be someone who is away, and dropping it would
 * free them, so it fails the run. A record with no callsign cannot affect any profile: it is skipped.
 */
async function fetchAbsences(apiKey: string, today: string): Promise<OutsideAbsence[]> {
  const { from, to } = absenceWindow(today);
  const parsed = parseAbsences(await fetchOutsideData("absences", `sub=absences&from=${from}&to=${to}`, apiKey));
  if (!parsed.ok) throw new SyncFailure(parsed.error, "absences");
  if (parsed.skippedWithCallsignCount > 0) {
    throw new SyncFailure(`${parsed.skippedWithCallsignCount} absence records with a callsign could not be read`, "absences");
  }
  if (parsed.skippedCount > 0) console.warn(`volunteer sync skipped ${parsed.skippedCount} absence records with no callsign`);
  return parsed.absences;
}

function toPlanProfile(row: Record<string, unknown>): PlanProfile {
  return {
    id: String(row.id),
    callsign: (row.callsign as string | null) ?? null,
    phone: (row.phone as string | null) ?? null,
    volunteerSystemCallsign: (row.volunteer_system_callsign as string | null) ?? null,
    deletedAt: (row.deleted_at as string | null) ?? null,
    isAppReviewDemo: row.is_app_review_demo === true,
    volunteerStatus: String(row.volunteer_status),
    availability: row.availability === "unavailable" ? "unavailable" : "available",
    availableFrom: (row.available_from as string | null) ?? null,
    availabilityOverrideAt: (row.availability_override_at as string | null) ?? null,
    availabilityOverrideAbsenceIds: (row.availability_override_absence_ids as string[] | null) ?? null,
  };
}

async function readProfiles(admin: SupabaseClient): Promise<PlanProfile[]> {
  const profiles: PlanProfile[] = [];
  for (let start = 0; ; start += PROFILE_PAGE_SIZE) {
    const { data, error } = await admin
      .from("profiles")
      .select(
        "id, callsign, phone, volunteer_system_callsign, deleted_at, is_app_review_demo, volunteer_status, availability, available_from, availability_override_at, availability_override_absence_ids",
      )
      .order("id")
      .range(start, start + PROFILE_PAGE_SIZE - 1);
    if (error) throw new SyncFailure("reading profiles failed", "database");
    profiles.push(...(data ?? []).map(toPlanProfile));
    if ((data ?? []).length < PROFILE_PAGE_SIZE) return profiles;
  }
}

async function applyPlan(admin: SupabaseClient, runId: string, plan: SyncPlan): Promise<Record<string, unknown>> {
  const { data, error } = await loggedRpc(admin, "volunteer_sync_apply", { p_run_id: runId, p_plan: plan });
  if (error) throw new SyncFailure("volunteer_sync_apply failed", "database");
  return (data ?? {}) as Record<string, unknown>;
}

async function recordFailure(
  admin: SupabaseClient,
  runId: string,
  reason: string,
  isCountDrop: boolean,
): Promise<number | null> {
  const { data, error } = await loggedRpc(admin, "volunteer_sync_fail", {
    p_run_id: runId,
    p_reason: reason,
    p_count_drop: isCountDrop,
  });
  if (error) return null;
  return typeof data === "number" ? data : null;
}

type PlannedRun = { plan: SyncPlan; skippedVolunteers: number };

async function fetchAndPlan(admin: SupabaseClient, start: RunStart, apiKey: string): Promise<PlannedRun> {
  const today = jerusalemToday(new Date());
  const { volunteers, skippedCount } = await fetchVolunteers(apiKey);
  const absences = await fetchAbsences(apiKey, today);
  // The cap check looks at the rows the API sent, before any unreadable one was dropped.
  const safety = checkRunSafety(
    { volunteerCount: volunteers.length + skippedCount, absenceCount: absences.length },
    start.lastGoodCounts,
    start.consecutiveCountDropFailures,
  );
  if (!safety.ok) throw new SyncFailure(safety.reason, "safety_check");
  if (skippedCount > 0) console.warn(`volunteer sync skipped ${skippedCount} unreadable volunteer records`);
  const profiles = await readProfiles(admin);
  return { plan: buildSyncPlan({ volunteers, profiles, absences, today }), skippedVolunteers: skippedCount };
}

async function readAlertRow(admin: SupabaseClient): Promise<AlertRow | null> {
  const { data, error } = await admin
    .from("volunteer_sync_state")
    .select("alert_open, alerted_unknown_statuses")
    .maybeSingle();
  return error || !data ? null : (data as AlertRow);
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function logEmail(kind: string, startedAt: number, ok: boolean, error: string | null) {
  writeLogLine(apiCallLine({
    target: "resend" satisfies CallTarget,
    endpoint: `${kind}_email`,
    ok,
    durationMs: Date.now() - startedAt,
    error,
  }));
}

async function sendDeveloperEmail(kind: string, subject: string, detail: string): Promise<boolean> {
  const startedAt = Date.now();
  const to = Deno.env.get("VOLUNTEER_SYNC_ALERT_EMAIL")?.trim();
  if (!to) {
    logEmail(kind, startedAt, false, "VOLUNTEER_SYNC_ALERT_EMAIL is not set, no email sent");
    return false;
  }
  try {
    const result = await sendTransactionalEmail({
      to,
      subject,
      htmlInner: `<p>${escapeHtml(detail)}</p>`,
      textInner: detail,
    });
    logEmail(kind, startedAt, result.ok, result.ok ? null : result.error);
    return result.ok;
  } catch {
    logEmail(kind, startedAt, false, "email send threw an error");
    return false;
  }
}

async function setAlertOpen(admin: SupabaseClient, alertOpen: boolean): Promise<void> {
  const { error } = await admin.from("volunteer_sync_state").update({ alert_open: alertOpen }).eq("id", true);
  if (error) console.error("saving alert_open failed");
}

type FailureInfo = { endpoint: string; reason: string };

async function alertOrRecover(admin: SupabaseClient, state: AfterRunState, failure: FailureInfo, row: AlertRow) {
  const decision = shouldAlert(
    {
      consecutiveFailures: state.consecutiveFailures,
      lastGoodAt: state.lastGoodAt,
      alertOpen: row.alert_open,
      runWasGood: state.runWasGood,
    },
    new Date(),
  );
  if (decision === "alert") {
    const detail = failureAlertText({
      endpoint: failure.endpoint,
      reason: sanitizeReason(failure.reason),
      consecutiveFailures: state.consecutiveFailures,
      lastGoodAt: state.lastGoodAt,
    });
    const sent = await sendDeveloperEmail("alert", "סנכרון מערכת המתנדבים נכשל", detail);
    if (sent) await setAlertOpen(admin, true);
  }
  if (decision === "recover") {
    const sent = await sendDeveloperEmail("recovery", "סנכרון מערכת המתנדבים חזר לפעול", "הריצה האחרונה הצליחה.");
    if (sent) await setAlertOpen(admin, false);
  }
}

async function alertUnknownStatuses(admin: SupabaseClient, found: string[], row: AlertRow) {
  const fresh = unknownStatusesToAlert(found, row.alerted_unknown_statuses ?? []);
  if (fresh.length === 0) return;
  const sent = await sendDeveloperEmail(
    "unknown_status",
    "ערך סטטוס לא מוכר במערכת המתנדבים",
    `ערכי סטטוס חדשים שלא מופו: ${fresh.join(", ")}. הסטטוס הקודם נשמר.`,
  );
  if (!sent) return;
  const known = [...(row.alerted_unknown_statuses ?? []), ...fresh];
  const { error } = await admin.from("volunteer_sync_state").update({ alerted_unknown_statuses: known }).eq("id", true);
  if (error) console.error("saving alerted statuses failed");
}

async function runAlerts(admin: SupabaseClient, state: AfterRunState, failure: FailureInfo, unknown: string[]) {
  const row = await readAlertRow(admin);
  if (!row) return;
  await alertOrRecover(admin, state, failure, row);
  await alertUnknownStatuses(admin, unknown, row);
}

function logRun(result: RunResult, startedAt: number, mode: string | null): void {
  writeLogLine(runLine({
    outcome: result.outcome,
    mode,
    counts: result.counts,
    durationMs: Date.now() - startedAt,
    consecutiveFailures: result.consecutiveFailures,
  }));
}

async function runGood(admin: SupabaseClient, start: RunStart, apiKey: string | undefined): Promise<RunResult> {
  if (!apiKey) throw new SyncFailure("VOLUNTEER_SYSTEM_API_KEY is not set", "config");
  const { plan, skippedVolunteers } = await fetchAndPlan(admin, start, apiKey);
  const applied = await applyPlan(admin, start.runId, plan);
  const outcome = start.mode === "live" ? "applied" : "reported";
  return { outcome, counts: { ...applied, skippedVolunteers, ignoredVolunteers: plan.notes.ignored.length }, unknownStatuses: plan.unknownStatuses };
}

async function runFailed(admin: SupabaseClient, start: RunStart, error: unknown): Promise<RunResult> {
  const reason = error instanceof SyncFailure ? error.message : "unexpected error";
  const endpoint = error instanceof SyncFailure ? error.endpoint : "sync";
  const failures = (await recordFailure(admin, start.runId, reason, endpoint === "safety_check")) ?? start.consecutiveFailures + 1;
  const state = { consecutiveFailures: failures, lastGoodAt: start.lastGoodAt, runWasGood: false };
  await runAlerts(admin, state, { endpoint, reason }, []);
  return { outcome: "failed", counts: { reason, endpoint }, unknownStatuses: [], consecutiveFailures: failures };
}

async function executeRun(admin: SupabaseClient, start: RunStart, apiKey: string | undefined): Promise<RunResult> {
  let result: RunResult;
  try {
    result = await runGood(admin, start, apiKey);
  } catch (error) {
    return await runFailed(admin, start, error);
  }
  const state = { consecutiveFailures: 0, lastGoodAt: new Date().toISOString(), runWasGood: true };
  await runAlerts(admin, state, { endpoint: "", reason: "" }, result.unknownStatuses);
  return { ...result, consecutiveFailures: 0 };
}

async function runSync(admin: SupabaseClient, apiKey: string | undefined): Promise<RunResult> {
  const startedAt = Date.now();
  const start = await beginRun(admin);
  if (!start) {
    const skipped: RunResult = { outcome: "skipped_locked", counts: {}, unknownStatuses: [] };
    logRun(skipped, startedAt, null);
    return skipped;
  }
  const result = await executeRun(admin, start, apiKey);
  logRun(result, startedAt, start.mode);
  return result;
}

async function readRunAction(req: Request): Promise<boolean> {
  try {
    const body = (await req.json()) as { action?: string };
    return body.action === "run";
  } catch {
    return false;
  }
}

async function handleRequest(req: Request): Promise<Response> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const apiKey = Deno.env.get("VOLUNTEER_SYSTEM_API_KEY");
  if (!supabaseUrl || !serviceKey) {
    console.error("volunteer sync cannot run: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing");
    return jsonResponse(500, { ok: false, error: "missing server settings" });
  }
  if (req.method !== "POST") return jsonResponse(405, { ok: false, error: "method not allowed" });
  const admin = createClient(supabaseUrl, serviceKey);
  if (!(await callerIsAllowed(admin, req, serviceKey))) {
    console.error("volunteer sync rejected a caller: bad or missing bearer token");
    return jsonResponse(401, { ok: false, error: "unauthorized" });
  }
  if (!(await readRunAction(req))) return jsonResponse(400, { ok: false, error: "unknown action" });

  try {
    const result = await runSync(admin, apiKey);
    return jsonResponse(200, { ok: result.outcome !== "failed", outcome: result.outcome, counts: result.counts });
  } catch (error) {
    console.error("volunteer sync could not start a run", error instanceof Error ? error.message : "");
    return jsonResponse(500, { ok: false, error: "run could not start" });
  }
}

/** Every exit path waits for the log lines to reach Datadog before the function can stop. */
async function handle(req: Request): Promise<Response> {
  try {
    return await handleRequest(req);
  } finally {
    await flushDatadogLogs();
  }
}

Deno.serve(handle);
