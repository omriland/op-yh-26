/**
 * Emails the site owner when yahpz.com crashes for someone (the whole page is replaced by
 * "משהו השתבש"). No Deno APIs here, so the unit tests can run it.
 */
import { redactLogMessage } from "./datadogPrivacy.ts";

export const MAX_BODY_CHARS = 20_000;
const MAX_MESSAGE_CHARS = 300;
const MAX_PAGE_CHARS = 200;
const MAX_STACK_LINES = 6;
const MAX_STACK_LINE_CHARS = 300;
const LOOKUP_TIMEOUT_MS = 5_000;
const EMAIL_TIMEOUT_MS = 10_000;

const LIVE_SITE_ORIGINS = new Set(["https://yahpz.com", "https://www.yahpz.com"]);

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
/** Phones, ID numbers and license plates, also with spaces or dashes inside. */
const LONG_NUMBER = /\d(?:[\s-]?\d){6,}/g;
/** The browser quotes the data it failed to read, and that data may be anything. */
const QUOTED_JSON = /"[\s\S]*" is not valid JSON/g;
/** Postgres refuses null characters and half emojis. Line breaks and tabs stay. */
// oxlint-disable-next-line no-control-regex
const UNSTORABLE = /[\u0000-\u0008\u000B-\u001F\u007F]|\p{Surrogate}/gu;
/** In React's own errors the number is the only thing that says what went wrong. */
const NUMBERS = /(React error #|\/errors\/)?\d+/g;
/** Built files get a new name on every release: EventPage-a1B2c3D4.js */
const BUILD_FILE_HASH = /-[\w-]{8}\.(?=js|css)/g;
const HEBREW_TEXT = /[\u0590-\u05FF]+(?:[\s"'״׳,.־-]+[\u0590-\u05FF]+)*/g;

export type CrashReport = {
  errorName: string;
  message: string;
  page: string;
  stack: string;
  version: string;
  browser: string;
  viewingAs: boolean;
};

/** Who the crash happened to. Signed in is checked against the sign-in server. */
export type CrashReporter = { signedIn: boolean; callsign: string | null };

export type CrashClaim = { shouldEmail: boolean; timesSeen: number };

export type CrashEmail = { subject: string; htmlInner: string };

export type CrashReportDeps = {
  /** Counts the crash, and says whether it is this call's turn to send the email. */
  claimEmail: (
    fingerprint: string,
    report: CrashReport,
    signedIn: boolean,
  ) => Promise<CrashClaim>;
  /** Gives the turn back, so that the next crash tries the email again. */
  releaseEmail: (fingerprint: string) => Promise<void>;
  findReporter: () => Promise<CrashReporter>;
  sendEmail: (email: CrashEmail) => Promise<boolean>;
  now: () => Date;
};

export function isLiveSiteOrigin(origin: string | null): boolean {
  return origin !== null && LIVE_SITE_ORIGINS.has(origin);
}

/** Drops what may identify a person: emails, long numbers, ids, and any Hebrew text. */
export function scrubCrashText(text: string): string {
  const withoutIds = text.replace(UUID, ":id").replace(QUOTED_JSON, '"[text]" is not valid JSON');
  return redactLogMessage(withoutIds)
    .replace(LONG_NUMBER, "[number]")
    .replace(HEBREW_TEXT, "[text]");
}

/** Scrubs before it cuts: half a phone number would not be recognised. */
function cleanField(value: unknown, maxChars: number): string {
  if (typeof value !== "string") return "";
  const scrubbed = scrubCrashText(value.replace(UNSTORABLE, ""));
  return scrubbed.slice(0, maxChars).replace(UNSTORABLE, "").trim();
}

function cleanLine(value: unknown, maxChars: number): string {
  return cleanField(value, maxChars).replace(/\s+/g, " ");
}

function cleanPage(value: unknown): string {
  const path = typeof value === "string" ? value.split(/[?#]/)[0] : "";
  return cleanLine(path, MAX_PAGE_CHARS) || "/";
}

function cleanStack(value: unknown): string {
  return cleanField(value, MAX_BODY_CHARS)
    .split("\n")
    .slice(0, MAX_STACK_LINES)
    .map((line) => line.slice(0, MAX_STACK_LINE_CHARS).replace(UNSTORABLE, ""))
    .join("\n");
}

export function parseCrashReport(body: unknown): CrashReport | null {
  if (typeof body !== "object" || body === null) return null;
  const fields = body as Record<string, unknown>;
  const message = cleanLine(fields.message, MAX_MESSAGE_CHARS);
  const stack = cleanStack(fields.stack);
  if (!message && !stack) return null;
  return {
    errorName: cleanLine(fields.errorName, 60) || "Error",
    message,
    page: cleanPage(fields.page),
    stack,
    version: cleanLine(fields.version, 40),
    browser: cleanLine(fields.browser, 250),
    viewingAs: fields.viewingAs === true,
  };
}

/** The same crash gives the same text, whatever row numbers were in the message. */
export function crashFingerprint(report: CrashReport): string {
  const message = report.message
    .replace(BUILD_FILE_HASH, ".")
    .replace(NUMBERS, (found, reactError) => reactError ? found : "#");
  return `${report.errorName} | ${message} | ${report.page}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function reporterText(callsign: string | null, viewingAs: boolean): string {
  if (!callsign) return "לא ידוע";
  return viewingAs ? `צפייה כמשתמש ${callsign}` : callsign;
}

export function buildCrashEmail(
  report: CrashReport,
  details: { callsign: string | null; timesSeen: number; at: Date },
): CrashEmail {
  const time = details.at.toLocaleString("he-IL", {
    timeZone: "Asia/Jerusalem",
    dateStyle: "short",
    timeStyle: "short",
  });
  const rows: Array<[label: string, value: string]> = [
    ["עמוד", report.page],
    ["או״ק", reporterText(details.callsign, report.viewingAs)],
    ["שעה", time],
    ["כמה פעמים עד עכשיו", String(details.timesSeen)],
    ["שגיאה", `${report.errorName}: ${report.message}`],
    ["דפדפן", report.browser],
    ["גרסה", report.version],
  ];
  const rowsHtml = rows
    .filter(([, value]) => value)
    .map(([label, value]) =>
      `<p style="margin:0 0 10px;"><strong>${label}:</strong> <bdi>${escapeHtml(value)}</bdi></p>`
    )
    .join("");
  const stackHtml = report.stack
    ? `<pre dir="ltr" style="margin:16px 0 0;padding:12px;background:#F6F8FA;font-size:12px;text-align:left;white-space:pre-wrap;word-break:break-word;">${escapeHtml(report.stack)}</pre>`
    : "";
  return {
    subject: `קריסה באתר: ${report.page}`,
    htmlInner:
      `<p style="margin:0 0 16px;">האתר קרס אצל משתמש/ת, והעמוד הוחלף בהודעה ״משהו השתבש״.</p>${rowsHtml}${stackHtml}`,
  };
}

/** A call that never answers must not hold the turn: the function could be stopped first. */
async function withTimeout<Result>(work: Promise<Result>, timeoutMs: number): Promise<Result> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const giveUp = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), timeoutMs);
  });
  return await Promise.race([work, giveUp]).finally(() => clearTimeout(timer));
}

const UNKNOWN_REPORTER: CrashReporter = { signedIn: false, callsign: null };

export type CrashReportOutcome = "emailed" | "already_known" | "invalid" | "email_failed";

export async function handleCrashReport(
  body: unknown,
  deps: CrashReportDeps,
): Promise<CrashReportOutcome> {
  const report = parseCrashReport(body);
  if (!report) return "invalid";

  const fingerprint = crashFingerprint(report);
  // The email matters more than the call sign, so a failed lookup does not stop it.
  const reporter = await withTimeout(deps.findReporter(), LOOKUP_TIMEOUT_MS)
    .catch(() => UNKNOWN_REPORTER);
  const claim = await deps.claimEmail(fingerprint, report, reporter.signedIn);
  if (!claim.shouldEmail) return "already_known";

  let sent = false;
  try {
    const email = buildCrashEmail(report, {
      callsign: reporter.callsign,
      timesSeen: claim.timesSeen,
      at: deps.now(),
    });
    sent = await withTimeout(deps.sendEmail(email), EMAIL_TIMEOUT_MS);
  } finally {
    if (!sent) await deps.releaseEmail(fingerprint);
  }
  return sent ? "emailed" : "email_failed";
}
