import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { installDatadogLogs } from "../_shared/datadogLog.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildCorsHeaders, jsonResponse as json, runWithCors } from "../_shared/cors.ts";
import {
  ANSWER_DEADLINE_MS,
  type Coordinate,
  createRequestQueue,
  kilometresFromTable,
  osrmTableUrl,
  parseDistanceRequest,
  splitIntoTables,
} from "../_shared/drivingDistance.ts";

installDatadogLogs("driving-distance");

/**
 * Driving distance from each point to one origin, for the website and the phone apps.
 * Body: { origin: {lat, lng}, points: [{lat, lng}] }. Answer: { km: (number | null)[] }.
 * Any signed-in user. Sends OSRM's public server coordinates only, and logs none of them.
 * The queue is per function instance: with a few dozen searches a day that keeps us
 * within the server's one request a second.
 */

const ALLOW_HEADERS = "authorization, x-client-info, apikey, content-type";
const OSRM_USER_AGENT = "driving-distance/1.0";

const requestQueue = createRequestQueue();

class QueueFullError extends Error {
  override name = "QueueFullError";
}

async function fetchTableKilometres(
  origin: Coordinate,
  points: Coordinate[],
  deadline: AbortSignal,
): Promise<(number | null)[]> {
  const wait = requestQueue.reserve(Date.now());
  if (wait === null) throw new QueueFullError("queue full");
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));

  const response = await fetch(osrmTableUrl(origin, points), {
    headers: { "User-Agent": OSRM_USER_AGENT },
    signal: deadline,
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`status ${response.status}`);
  }
  const kilometres = kilometresFromTable(await response.json(), points.length);
  if (!kilometres) throw new Error("unusable answer");
  return kilometres;
}

Deno.serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req, ALLOW_HEADERS);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const deadline = AbortSignal.timeout(ANSWER_DEADLINE_MS);
  return await runWithCors(corsHeaders, async () => {
    if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!supabaseUrl || !anonKey) return json(503, { error: "not_configured" });

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json(401, { error: "unauthorized" });
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: userError } = await userClient.auth.getUser();
    if (userError || !user) return json(401, { error: "unauthorized" });

    const request = parseDistanceRequest(await req.json().catch(() => null));
    if (!request) return json(400, { error: "invalid_body" });

    const tables = splitIntoTables(request.points);
    const results = await Promise.allSettled(
      tables.map((points) => fetchTableKilometres(request.origin, points, deadline)),
    );
    for (const result of results) {
      if (result.status === "fulfilled") continue;
      // The error name only: a fetch error's message can hold the address with the coordinates.
      console.error("driving-distance routing failed", result.reason instanceof Error ? result.reason.name : "unknown");
    }
    // The first table holds the nearest points. Without it the apps would list people farther
    // away on top, so the whole answer fails.
    const [nearest] = results;
    if (nearest.status === "rejected") {
      const isBusy = nearest.reason instanceof QueueFullError;
      return isBusy ? json(429, { error: "busy" }) : json(502, { error: "routing_failed" });
    }
    // A later table that failed does not cost the distances of the nearest points.
    const km = results.flatMap((result, index) =>
      result.status === "fulfilled" ? result.value : tables[index].map(() => null)
    );
    return json(200, { km });
  });
});
