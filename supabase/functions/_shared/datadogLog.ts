import { redactLogMessage } from "./datadogPrivacy.ts";

export type DatadogLogStatus = "debug" | "info" | "warn" | "error";

export type DatadogLogBody = {
  message: string;
  status: DatadogLogStatus;
  service: string;
  ddsource: "supabase-edge";
  ddtags: "env:production";
};

const CONSOLE_LEVELS = ["log", "info", "warn", "error", "debug"] as const;
type ConsoleLevel = (typeof CONSOLE_LEVELS)[number];

const patchedConsoles = new WeakSet<object>();
const pendingSends = new Set<Promise<unknown>>();
const FLUSH_TIMEOUT_MS = 5_000;

/**
 * Wait for log lines still on their way to Datadog. An Edge Function can stop right after
 * it returns its response, so call this before every return. Gives up after a few seconds.
 */
export async function flushDatadogLogs(): Promise<void> {
  if (pendingSends.size === 0) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const giveUp = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, FLUSH_TIMEOUT_MS);
  });
  await Promise.race([Promise.allSettled([...pendingSends]), giveUp]);
  clearTimeout(timer);
}

export function logIntakeUrl(site: string): string {
  const trimmed = site.trim() || "datadoghq.com";
  return `https://http-intake.logs.${trimmed}/api/v2/logs`;
}

/** Keep the words we need. Drop row payloads that may hold a volunteer's details. */
export function formatLogArg(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof Error) return value.message;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return [record.message, record.code]
      .filter((part): part is string => typeof part === "string" && part.trim() !== "")
      .join(" ");
  }
  return "";
}

export function buildDatadogLog(
  service: string,
  status: DatadogLogStatus,
  args: unknown[],
): DatadogLogBody | null {
  const message = redactLogMessage(
    args.map(formatLogArg).filter((part) => part !== "").join(" "),
  ).trim();
  if (!message) return null;
  return {
    message,
    status,
    service,
    ddsource: "supabase-edge",
    ddtags: "env:production",
  };
}

export function postDatadogLog(input: {
  site: string;
  apiKey: string;
  body: DatadogLogBody;
  fetchImpl?: typeof fetch;
}): Promise<Response> {
  const fetchImpl = input.fetchImpl ?? fetch;
  return fetchImpl(logIntakeUrl(input.site), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "DD-API-KEY": input.apiKey,
    },
    body: JSON.stringify([input.body]),
  });
}

function statusFor(level: ConsoleLevel): DatadogLogStatus {
  if (level === "log") return "info";
  return level;
}

type EnvGet = (name: string) => string | undefined;

function denoEnv(name: string): string | undefined {
  const deno = (globalThis as {
    Deno?: { env: { get(key: string): string | undefined } };
  }).Deno;
  return deno?.env.get(name);
}

/**
 * Forward this function's console output to Datadog when DD_API_KEY is set.
 * With no key, console behaves as before and nothing is sent.
 */
export function installDatadogLogs(
  service: string,
  deps?: {
    consoleImpl?: Console;
    getEnv?: EnvGet;
    fetchImpl?: typeof fetch;
  },
): void {
  const target = deps?.consoleImpl ?? console;
  if (patchedConsoles.has(target)) return;
  patchedConsoles.add(target);
  const getEnv = deps?.getEnv ?? denoEnv;
  const fetchImpl = deps?.fetchImpl ?? fetch;

  for (const level of CONSOLE_LEVELS) {
    const original = target[level].bind(target);
    target[level] = ((...args: unknown[]) => {
      original(...args);
      const apiKey = getEnv("DD_API_KEY")?.trim();
      if (!apiKey) return;
      const body = buildDatadogLog(service, statusFor(level), args);
      if (!body) return;
      const send = postDatadogLog({
        site: getEnv("DD_SITE")?.trim() || "datadoghq.com",
        apiKey,
        body,
        fetchImpl,
      }).catch(() => {});
      pendingSends.add(send);
      void send.finally(() => pendingSends.delete(send));
    }) as Console[ConsoleLevel];
  }
}
