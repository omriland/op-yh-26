import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { installDatadogLogs } from "../_shared/datadogLog.ts";
import { sendTransactionalEmail } from "../_shared/email.ts";
import { constantTimeEqual } from "../_shared/partnerCrypto.ts";
import { jerusalemToday } from "../_shared/volunteerAvailabilityPlan.ts";
import {
  checkRunSafety,
  shouldAlert,
  unknownStatusesToAlert,
  type LastGoodCounts,
} from "../_shared/volunteerSyncGuards.ts";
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
};

type RunResult = {
  outcome: "skipped_locked" | "reported" | "applied" | "failed";
  counts: Record<string, unknown>;
  unknownStatuses: string[];
};

type AlertRow = { alert_open: boolean; alerted_unknown_statuses: string[] };

type AfterRunState = {
  consecutiveFailures: number;
  lastGoodAt: string | null;
  runWasGood: boolean;
};

class SyncFailure extends Error {}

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
  };
}

async function beginRun(admin: SupabaseClient): Promise<RunStart | null> {
  const { data, error } = await admin.rpc("volunteer_sync_begin");
  if (error) throw new Error("volunteer_sync_begin failed");
  return data ? readRunStart(data as Record<string, unknown>) : null;
}

async function fetchOutsideData(subPath: string, apiKey: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(`${VOLUNTEER_SYSTEM_BASE_URL}?action=public_api&${subPath}`, {
      headers: { "X-Api-Key": apiKey },
      signal: controller.signal,
    });
    if (!response.ok) throw new SyncFailure(`volunteer system answered HTTP ${response.status}`);
    const envelope = parseEnvelope(await response.json());
    if (!envelope.ok) throw new SyncFailure(`volunteer system error: ${envelope.error}`);
    return envelope.data;
  } catch (error) {
    if (error instanceof SyncFailure) throw error;
    if (controller.signal.aborted) throw new SyncFailure("volunteer system call timed out");
    throw new SyncFailure("volunteer system call failed");
  } finally {
    clearTimeout(timer);
  }
}

type FetchedVolunteers = { volunteers: OutsideVolunteer[]; skippedCount: number };

async function fetchVolunteers(apiKey: string): Promise<FetchedVolunteers> {
  const parsed = parseVolunteers(await fetchOutsideData("sub=volunteers", apiKey));
  if (!parsed.ok) throw new SyncFailure(parsed.error);
  return { volunteers: parsed.volunteers, skippedCount: parsed.skippedCount };
}

/** A snapshot with a dropped absence would replace the stored list and free people who are away. */
async function fetchAbsences(apiKey: string, today: string): Promise<OutsideAbsence[]> {
  const { from, to } = absenceWindow(today);
  const parsed = parseAbsences(await fetchOutsideData(`sub=absences&from=${from}&to=${to}`, apiKey));
  if (!parsed.ok) throw new SyncFailure(parsed.error);
  if (parsed.skippedCount > 0) throw new SyncFailure(`${parsed.skippedCount} absence records could not be read`);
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
    if (error) throw new SyncFailure("reading profiles failed");
    profiles.push(...(data ?? []).map(toPlanProfile));
    if ((data ?? []).length < PROFILE_PAGE_SIZE) return profiles;
  }
}

async function applyPlan(admin: SupabaseClient, runId: string, plan: SyncPlan): Promise<Record<string, unknown>> {
  const { data, error } = await admin.rpc("volunteer_sync_apply", { p_run_id: runId, p_plan: plan });
  if (error) throw new SyncFailure("volunteer_sync_apply failed");
  return (data ?? {}) as Record<string, unknown>;
}

async function recordFailure(admin: SupabaseClient, runId: string, reason: string): Promise<number | null> {
  const { data, error } = await admin.rpc("volunteer_sync_fail", { p_run_id: runId, p_reason: reason });
  if (error) {
    console.error("volunteer_sync_fail failed");
    return null;
  }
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
    start.consecutiveFailures,
  );
  if (!safety.ok) throw new SyncFailure(safety.reason);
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

async function sendDeveloperEmail(subject: string, detail: string): Promise<boolean> {
  const to = Deno.env.get("VOLUNTEER_SYNC_ALERT_EMAIL")?.trim();
  if (!to) {
    console.warn("VOLUNTEER_SYNC_ALERT_EMAIL is not set, no alert sent");
    return false;
  }
  const result = await sendTransactionalEmail({
    to,
    subject,
    htmlInner: `<p>${escapeHtml(detail)}</p>`,
    textInner: detail,
  });
  if (!result.ok) console.error("volunteer sync alert email failed");
  return result.ok;
}

async function setAlertOpen(admin: SupabaseClient, alertOpen: boolean): Promise<void> {
  const { error } = await admin.from("volunteer_sync_state").update({ alert_open: alertOpen }).eq("id", true);
  if (error) console.error("saving alert_open failed");
}

async function alertOrRecover(admin: SupabaseClient, state: AfterRunState, reason: string, row: AlertRow) {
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
    const sent = await sendDeveloperEmail("סנכרון מערכת המתנדבים נכשל", `הסנכרון נכשל. סיבה אחרונה: ${reason}`);
    if (sent) await setAlertOpen(admin, true);
  }
  if (decision === "recover") {
    const sent = await sendDeveloperEmail("סנכרון מערכת המתנדבים חזר לפעול", "הריצה האחרונה הצליחה.");
    if (sent) await setAlertOpen(admin, false);
  }
}

async function alertUnknownStatuses(admin: SupabaseClient, found: string[], row: AlertRow) {
  const fresh = unknownStatusesToAlert(found, row.alerted_unknown_statuses ?? []);
  if (fresh.length === 0) return;
  const sent = await sendDeveloperEmail(
    "ערך סטטוס לא מוכר במערכת המתנדבים",
    `ערכי סטטוס חדשים שלא מופו: ${fresh.join(", ")}. הסטטוס הקודם נשמר.`,
  );
  if (!sent) return;
  const known = [...(row.alerted_unknown_statuses ?? []), ...fresh];
  const { error } = await admin.from("volunteer_sync_state").update({ alerted_unknown_statuses: known }).eq("id", true);
  if (error) console.error("saving alerted statuses failed");
}

async function runAlerts(admin: SupabaseClient, state: AfterRunState, reason: string, unknown: string[]) {
  const row = await readAlertRow(admin);
  if (!row) return;
  await alertOrRecover(admin, state, reason, row);
  await alertUnknownStatuses(admin, unknown, row);
}

function logRun(result: RunResult, startedAt: number, mode: string | null): void {
  console.log(
    JSON.stringify({
      event: "volunteer_sync_run",
      outcome: result.outcome,
      mode,
      counts: result.counts,
      durationMs: Date.now() - startedAt,
    }),
  );
}

async function runGood(admin: SupabaseClient, start: RunStart, apiKey: string | undefined): Promise<RunResult> {
  if (!apiKey) throw new SyncFailure("VOLUNTEER_SYSTEM_API_KEY is not set");
  const { plan, skippedVolunteers } = await fetchAndPlan(admin, start, apiKey);
  const applied = await applyPlan(admin, start.runId, plan);
  const outcome = start.mode === "live" ? "applied" : "reported";
  return { outcome, counts: { ...applied, skippedVolunteers, ignoredVolunteers: plan.notes.ignored.length }, unknownStatuses: plan.unknownStatuses };
}

async function runFailed(admin: SupabaseClient, start: RunStart, error: unknown): Promise<RunResult> {
  const reason = error instanceof SyncFailure ? error.message : "unexpected error";
  const failures = (await recordFailure(admin, start.runId, reason)) ?? start.consecutiveFailures + 1;
  const state = { consecutiveFailures: failures, lastGoodAt: start.lastGoodAt, runWasGood: false };
  await runAlerts(admin, state, reason, []);
  return { outcome: "failed", counts: { reason }, unknownStatuses: [] };
}

async function executeRun(admin: SupabaseClient, start: RunStart, apiKey: string | undefined): Promise<RunResult> {
  let result: RunResult;
  try {
    result = await runGood(admin, start, apiKey);
  } catch (error) {
    return await runFailed(admin, start, error);
  }
  const state = { consecutiveFailures: 0, lastGoodAt: new Date().toISOString(), runWasGood: true };
  await runAlerts(admin, state, "", result.unknownStatuses);
  return result;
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

async function handle(req: Request): Promise<Response> {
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

Deno.serve(handle);
