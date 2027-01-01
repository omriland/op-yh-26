import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { buildCorsHeaders, jsonResponse, runWithCors } from "../_shared/cors.ts";
import {
  type CrashReportDeps,
  handleCrashReport,
  isLiveSiteOrigin,
  MAX_BODY_CHARS,
} from "../_shared/crashReport.ts";
import { installDatadogLogs } from "../_shared/datadogLog.ts";
import { sendTransactionalEmail } from "../_shared/email.ts";

installDatadogLogs("crash-report");

/**
 * Called by the website when a page crashes. Sign-in is optional: the login page and the
 * fill links can crash too. The database limits how many emails can go out.
 */
const ALLOW_HEADERS = "authorization, x-client-info, apikey, content-type";

function connectDeps(
  supabaseUrl: string,
  serviceKey: string,
  alertEmail: string,
  userToken: string,
): CrashReportDeps {
  const adminClient = createClient(supabaseUrl, serviceKey);
  return {
    async claimEmail(fingerprint, report, signedIn) {
      const { data, error } = await adminClient
        .rpc("claim_crash_email", {
          p_fingerprint: fingerprint,
          p_error: `${report.errorName}: ${report.message}`,
          p_page: report.page,
          p_version: report.version,
          p_signed_in: signedIn,
        })
        .single<{ should_email: boolean; times_seen: number }>();
      if (error) throw new Error(`claim_crash_email: ${error.message}`);
      return { shouldEmail: data.should_email, timesSeen: data.times_seen };
    },
    async releaseEmail(fingerprint) {
      const { error } = await adminClient.rpc("release_crash_email", {
        p_fingerprint: fingerprint,
      });
      if (error) console.error("crash-report: release", error.message);
    },
    async findReporter() {
      const { data } = await adminClient.auth.getUser(userToken);
      if (!data.user) return { signedIn: false, callsign: null };
      const { data: profile } = await adminClient
        .from("profiles")
        .select("callsign")
        .eq("id", data.user.id)
        .maybeSingle<{ callsign: string | null }>();
      return { signedIn: true, callsign: profile?.callsign ?? null };
    },
    async sendEmail(email) {
      const result = await sendTransactionalEmail({ to: alertEmail, ...email });
      if (!result.ok) console.error("crash-report: email", result.error, result.detail);
      return result.ok;
    },
    now: () => new Date(),
  };
}

Deno.serve((req: Request) => {
  const corsHeaders = buildCorsHeaders(req, ALLOW_HEADERS);
  return runWithCors(corsHeaders, async () => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (req.method !== "POST") return jsonResponse(405, { error: "method_not_allowed" });
    if (!isLiveSiteOrigin(req.headers.get("Origin"))) {
      return jsonResponse(403, { error: "origin_not_allowed" });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const alertEmail = Deno.env.get("CRASH_ALERT_EMAIL")?.trim();
    if (!supabaseUrl || !serviceKey || !alertEmail) {
      console.error("crash-report: missing settings");
      return jsonResponse(500, { error: "not_configured" });
    }

    const rawBody = await req.text();
    if (rawBody.length > MAX_BODY_CHARS) return jsonResponse(413, { error: "too_large" });
    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return jsonResponse(400, { error: "invalid" });
    }

    const userToken = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    try {
      const deps = connectDeps(supabaseUrl, serviceKey, alertEmail, userToken);
      const outcome = await handleCrashReport(body, deps);
      if (outcome === "invalid") return jsonResponse(400, { error: "invalid" });
      if (outcome === "email_failed") return jsonResponse(502, { error: "email_failed" });
      return jsonResponse(200, { ok: true });
    } catch (error) {
      console.error("crash-report:", error);
      return jsonResponse(500, { error: "failed" });
    }
  });
});
