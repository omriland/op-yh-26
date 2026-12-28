import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import Anthropic from "npm:@anthropic-ai/sdk@1.4.0";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { installDatadogLogs } from "../_shared/datadogLog.ts";
import { buildCorsHeaders, jsonResponse as json, runWithCors } from "../_shared/cors.ts";
import {
  buildReportMessages,
  readComposeRequest,
  REPORT_EFFORT,
  REPORT_MAX_TOKENS,
  REPORT_MODEL,
  REPORT_REQUESTS_PER_MINUTE,
  REPORT_REQUESTS_PER_MONTH,
  type ComposeLine,
} from "../_shared/reportCompose.ts";
import { buildReportSystemPrompt } from "../_shared/reportPrompt.ts";
import type { ReportVocab } from "../_shared/reportQueries.ts";
import { jerusalemToday } from "../_shared/smartSearchPrompt.ts";

installDatadogLogs("report-compose");

/**
 * One request in the reports chat, for managers only. Claude Sonnet 5.6 writes a page and names
 * the queries it needs; the answer is streamed to the browser, which checks and runs it. The
 * model gets the request, the chat, the code of the page and the closed lists. It never gets
 * events or computed numbers.
 *
 * Secret: ANTHROPIC_API_KEY.
 */

const ALLOW_HEADERS = "authorization, x-client-info, apikey, content-type";
const MODEL_TIMEOUT_MS = 140_000;
const VOCAB_TTL_MS = 10 * 60 * 1000;

type Outcome = "answered" | "repaired" | "failed" | "refused" | "stopped";

let vocabCache: { at: number; vocab: ReportVocab } | null = null;

async function readVocab(adminClient: SupabaseClient): Promise<ReportVocab> {
  if (vocabCache && Date.now() - vocabCache.at < VOCAB_TTL_MS) return vocabCache.vocab;
  const tables = ["event_types", "districts", "vehicle_kinds"];
  const [eventTypes, districts, vehicleKinds] = await Promise.all(tables.map(async (table) => {
    const { data, error } = await adminClient.from(table).select("name").eq("active", true).order("name");
    if (error) throw error;
    return (data ?? []).map((row: { name: string }) => row.name);
  }));
  vocabCache = { at: Date.now(), vocab: { eventTypes, districts, vehicleKinds } };
  return vocabCache.vocab;
}

/**
 * Takes a place in the log before the model is called, so requests sent together count too.
 * Returns the row's id, or which limit was reached.
 */
async function takePlace(
  adminClient: SupabaseClient,
  userId: string,
): Promise<{ id: number } | { error: "rate_limited" | "month_limit" }> {
  const minuteAgo = new Date(Date.now() - 60_000).toISOString();
  const monthStart = `${jerusalemToday(new Date()).slice(0, 7)}-01T00:00:00Z`;
  const { data: row, error } = await adminClient
    .from("report_chat_log")
    .insert({ user_id: userId, model: REPORT_MODEL, outcome: "stopped" })
    .select("id")
    .single();
  if (error) throw error;
  const counted = () => adminClient.from("report_chat_log").select("id", { count: "exact", head: true });
  const [mine, everyone] = await Promise.all([
    counted().eq("user_id", userId).gte("created_at", minuteAgo),
    counted().gte("created_at", monthStart),
  ]);
  if (mine.error ?? everyone.error) throw mine.error ?? everyone.error;
  const isTooFast = (mine.count ?? 0) > REPORT_REQUESTS_PER_MINUTE;
  const isMonthOver = (everyone.count ?? 0) > REPORT_REQUESTS_PER_MONTH;
  if (!isTooFast && !isMonthOver) return { id: row.id };
  // A refused request never reached the model, so it gives its place back.
  await adminClient.from("report_chat_log").delete().eq("id", row.id);
  return { error: isMonthOver ? "month_limit" : "rate_limited" };
}

function stopOf(reason: string | null): { stop: "complete" | "cut" | "refused" } {
  if (reason === "refusal") return { stop: "refused" };
  return { stop: reason === "end_turn" ? "complete" : "cut" };
}

Deno.serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req, ALLOW_HEADERS);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  return runWithCors(corsHeaders, async () => {
    if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
    if (!supabaseUrl || !anonKey || !serviceKey || !apiKey) return json(503, { error: "not_configured" });

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json(401, { error: "unauthorized" });
    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: { user }, error: userError } = await userClient.auth.getUser();
    if (userError || !user) return json(401, { error: "unauthorized" });
    const { data: isBuilder, error: roleError } = await userClient.rpc("can_build_reports");
    if (roleError) return json(502, { error: "server_error" });
    if (isBuilder !== true) return json(403, { error: "forbidden" });

    const composeRequest = readComposeRequest(await req.json().catch(() => null));
    if ("error" in composeRequest) return json(400, { error: composeRequest.error });

    const adminClient = createClient(supabaseUrl, serviceKey);
    let vocab: ReportVocab;
    let logId: number;
    try {
      vocab = await readVocab(adminClient);
      const place = await takePlace(adminClient, user.id);
      if ("error" in place) return json(429, { error: place.error });
      logId = place.id;
    } catch (err) {
      console.error("report-compose setup failed", (err as { message?: string }).message);
      return json(502, { error: "server_error" });
    }

    const started = Date.now();
    const finish = async (outcome: Outcome, usage?: Anthropic.Usage) => {
      const { error } = await adminClient.from("report_chat_log").update({
        outcome,
        input_tokens: (usage?.input_tokens ?? 0) + (usage?.cache_creation_input_tokens ?? 0),
        cached_tokens: usage?.cache_read_input_tokens ?? 0,
        output_tokens: usage?.output_tokens ?? 0,
        latency_ms: Date.now() - started,
      }).eq("id", logId);
      if (error) console.error("report-compose log failed", error.message);
    };

    const client = new Anthropic({ apiKey, timeout: MODEL_TIMEOUT_MS, maxRetries: 1 });
    const modelStream = client.messages.stream({
      model: REPORT_MODEL,
      max_tokens: REPORT_MAX_TOKENS,
      output_config: { effort: REPORT_EFFORT },
      system: [{ type: "text", text: buildReportSystemPrompt(vocab), cache_control: { type: "ephemeral" } }],
      messages: buildReportMessages(composeRequest, jerusalemToday(new Date())),
    });

    let isStopped = false;
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (line: ComposeLine) => {
          if (!isStopped) controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
        };
        try {
          modelStream.on("text", (text) => send({ text }));
          const message = await modelStream.finalMessage();
          const line = stopOf(message.stop_reason);
          send(line);
          const outcome = line.stop === "refused" ? "refused" : line.stop === "cut" ? "failed" : composeRequest.repair ? "repaired" : "answered";
          await finish(outcome, message.usage);
        } catch (err) {
          if (isStopped) {
            await finish("stopped", modelStream.currentMessage?.usage);
            return;
          }
          const isTimeout = err instanceof Anthropic.APIConnectionTimeoutError;
          console.error("report-compose model call failed", err instanceof Anthropic.APIError ? err.status : "");
          send({ error: isTimeout ? "timeout" : "model_error" });
          await finish("failed", modelStream.currentMessage?.usage);
        }
        if (!isStopped) controller.close();
      },
      cancel() {
        // The manager pressed stop, or left the page: the model stops writing, and costs, at once.
        isStopped = true;
        modelStream.abort();
      },
    });
    return new Response(body, {
      headers: { ...corsHeaders, "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
    });
  });
});
