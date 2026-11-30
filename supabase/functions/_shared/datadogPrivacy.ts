/** Strip secrets and personal details before anything is sent to Datadog. */

const SECRET_QUERY_KEYS = new Set([
  "access_token",
  "refresh_token",
  "provider_token",
  "token",
  "token_hash",
  "invite_token",
  "fill_token",
  "track_token",
  "t",
  "code",
  "error_description",
  "password",
  "key",
  "api_key",
  "apikey",
  "q",
]);

const FULL_QUERY_HOST_SUFFIXES = [
  ".supabase.co",
  "maps.googleapis.com",
  "places.googleapis.com",
  "maps.gstatic.com",
];

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const IL_PHONE = /(?:\+972[-\s]?|0)5\d[-\s]?\d{3}[-\s]?\d{4}/g;
const LONG_SECRET = /\b(?:[A-Za-z0-9+/]{32,}={0,2}|[A-Za-z0-9_-]{32,})\b/g;

export type TelemetryEvent = {
  view?: { url?: string; referrer?: string };
  action?: { target?: { name?: string } };
  error?: { message?: string; stack?: string; resource?: { url?: string } };
  resource?: { url?: string };
};

function stripsFullQuery(hostname: string): boolean {
  return FULL_QUERY_HOST_SUFFIXES.some((suffix) =>
    hostname === suffix || hostname.endsWith(suffix)
  );
}

function stripSecretParams(params: URLSearchParams): void {
  for (const key of [...params.keys()]) {
    if (SECRET_QUERY_KEYS.has(key.toLowerCase())) params.delete(key);
  }
}

export function redactUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw;
  }
  if (stripsFullQuery(url.hostname)) url.search = "";
  else stripSecretParams(url.searchParams);
  if (url.hash.includes("=")) {
    const hashParams = new URLSearchParams(url.hash.slice(1));
    stripSecretParams(hashParams);
    const next = hashParams.toString();
    url.hash = next ? `#${next}` : "";
  }
  return url.toString();
}

export function redactLogMessage(message: string): string {
  return message
    .replace(/https?:\/\/[^\s)]+/gi, (found) => redactUrl(found))
    .replace(EMAIL, "[email]")
    .replace(IL_PHONE, "[phone]")
    .replace(LONG_SECRET, "[secret]");
}

export function scrubTelemetryEvent(event: TelemetryEvent): void {
  if (event.view?.url) event.view.url = redactUrl(event.view.url);
  if (event.view?.referrer) event.view.referrer = redactUrl(event.view.referrer);
  if (event.action?.target?.name) {
    event.action.target.name = redactLogMessage(event.action.target.name);
  }
  if (event.error?.message) event.error.message = redactLogMessage(event.error.message);
  if (event.error?.stack) event.error.stack = redactLogMessage(event.error.stack);
  if (event.error?.resource?.url) {
    event.error.resource.url = redactUrl(event.error.resource.url);
  }
  if (event.resource?.url) event.resource.url = redactUrl(event.resource.url);
}
