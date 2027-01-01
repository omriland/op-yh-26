/**
 * Emails the site owner when yahpz.com crashes for someone (the whole page is replaced by
 * "משהו השתבש"). No Deno APIs here, so the unit tests can run it.
 */
import { redactLogMessage } from "./datadogPrivacy.ts";

export const MAX_BODY_CHARS = 20_000;
const MAX_MESSAGE_CHARS = 300;
const MAX_PAGE_CHARS = 200;
const MAX_STACK_LINES = 6;

const LIVE_SITE_ORIGINS = new Set(["https://yahpz.com", "https://www.yahpz.com"]);

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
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

export type CrashClaim = { shouldEmail: boolean; timesSeen: number };

export type CrashEmail = { subject: string; htmlInner: string };

export type CrashReportDeps = {
  /** Counts the crash, and says whether it is this call's turn to send the email. */
  claimEmail: (fingerprint: string, report: CrashReport) => Promise<CrashClaim>;
  /** Gives the turn back, so that the next crash tries the email again. */
  releaseEmail: (fingerprint: string) => Promise<void>;
  /** The signed-in person's call sign, or null when nobody is signed in or it is not found. */
  findCallsign: () => Promise<string | null>;
  sendEmail: (email: CrashEmail) => Promise<boolean>;
  now: () => Date;
};

export function isLiveSiteOrigin(origin: string | null): boolean {
  return origin !== null && LIVE_SITE_ORIGINS.has(origin);
}

/** Drops what may identify a person: emails, phones, ids, and any Hebrew text. */
export function scrubCrashText(text: string): string {
  return redactLogMessage(text.replace(UUID, ":id")).replace(HEBREW_TEXT, "[text]");
}

function textField(value: unknown, maxChars: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxChars) : "";
}

function pageOnly(rawPage: string): string {
  const path = rawPage.split(/[?#]/)[0];
  return scrubCrashText(path) || "/";
}

export function parseCrashReport(body: unknown): CrashReport | null {
  if (typeof body !== "object" || body === null) return null;
  const fields = body as Record<string, unknown>;
  const message = scrubCrashText(textField(fields.message, MAX_MESSAGE_CHARS));
  const errorName = scrubCrashText(textField(fields.errorName, 60)) || "Error";
  if (!message && errorName === "Error") return null;
  const stackLines = textField(fields.stack, MAX_BODY_CHARS).split("\n").slice(0, MAX_STACK_LINES);
  return {
    errorName,
    message,
    page: pageOnly(textField(fields.page, MAX_PAGE_CHARS)),
    stack: scrubCrashText(stackLines.join("\n")),
    version: textField(fields.version, 40).replace(/[^\w.-]/g, ""),
    browser: scrubCrashText(textField(fields.browser, 250)),
    viewingAs: fields.viewingAs === true,
  };
}

/** The same crash gives the same text, whatever numbers were in the message. */
export function crashFingerprint(report: CrashReport): string {
  const message = report.message.replace(BUILD_FILE_HASH, ".").replace(/\d+/g, "#");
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

export type CrashReportOutcome = "emailed" | "already_known" | "invalid" | "email_failed";

export async function handleCrashReport(
  body: unknown,
  deps: CrashReportDeps,
): Promise<CrashReportOutcome> {
  const report = parseCrashReport(body);
  if (!report) return "invalid";

  const fingerprint = crashFingerprint(report);
  const claim = await deps.claimEmail(fingerprint, report);
  if (!claim.shouldEmail) return "already_known";

  let sent = false;
  try {
    // The email matters more than the call sign, so a failed lookup does not stop it.
    const callsign = await deps.findCallsign().catch(() => null);
    sent = await deps.sendEmail(
      buildCrashEmail(report, { callsign, timesSeen: claim.timesSeen, at: deps.now() }),
    );
  } finally {
    if (!sent) await deps.releaseEmail(fingerprint);
  }
  return sent ? "emailed" : "email_failed";
}
