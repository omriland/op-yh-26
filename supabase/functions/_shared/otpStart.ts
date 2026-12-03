import { buildOtpSmsMessage, type OtpSmsPurpose } from "./otpSms.ts";

/** Keep in sync with `OTP_START_COOLDOWN_MS` in src/lib/otpStartPolicy.ts */
export const START_COOLDOWN_MS = 100 * 1000;
export const CODE_TTL_MS = 10 * 60 * 1000;

export type StartProfile = {
  phone: string | null;
  otp_login_enabled: boolean;
  otp_users_page_enabled: boolean;
};

export type OtpStartResult = { status: number; body: Record<string, unknown> };

type ChallengeRow = {
  user_id: string;
  purpose: OtpSmsPurpose;
  code_hash: string;
  expires_at: string;
  attempts: number;
  created_at: string;
};

export type OtpStartDeps = {
  nowMs(): number;
  /** Per-isolate record of the last start per user and purpose. */
  cooldown: Map<string, number>;
  isImpersonating(): Promise<boolean>;
  loadProfile(): Promise<StartProfile | null>;
  loadFreshChallenge(nowIso: string): Promise<{ created_at: string } | null>;
  saveChallenge(row: ChallengeRow): Promise<boolean>;
  storedCodeHash(): Promise<string | null>;
  deleteChallenge(codeHash: string): Promise<void>;
  newCode(): string;
  hashCode(code: string): Promise<string>;
  sendSms(e164: string, message: string): Promise<{ ok: true } | { ok: false; error: string }>;
};

export function phoneDigits(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 10);
}

export function isValidIlMobile(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const digits = phoneDigits(raw);
  return digits.length === 10 && digits.startsWith("05");
}

export function toE164IlMobile(raw: string | null | undefined): string | null {
  if (!isValidIlMobile(raw)) return null;
  return `+972${phoneDigits(raw!).slice(1)}`;
}

export function maskIlMobile(raw: string | null | undefined): string | null {
  if (!isValidIlMobile(raw)) return null;
  const digits = phoneDigits(raw!);
  return `${digits.slice(0, 3)}-***-${digits.slice(6)}`;
}

export function shouldReuseOtpChallenge(
  createdAtIso: string,
  nowMs: number,
  cooldownMs: number,
): boolean {
  const createdMs = Date.parse(createdAtIso);
  if (!Number.isFinite(createdMs)) return false;
  return nowMs - createdMs < cooldownMs;
}

function fail(status: number, error: string): OtpStartResult {
  return { status, body: { error } };
}

/**
 * Starts a login or users-page OTP.
 *
 * A start that did not end in a sent SMS must leave nothing behind: neither
 * the cooldown claim nor the stored code. Otherwise the person's next try
 * inside the cooldown is answered "sent" and no text ever goes out.
 */
export async function runOtpStart(
  deps: OtpStartDeps,
  userId: string,
  purpose: OtpSmsPurpose,
): Promise<OtpStartResult> {
  if (await deps.isImpersonating()) {
    return fail(403, "לא ניתן לשלוח OTP במצב צפייה כמשתמש.");
  }
  if (purpose !== "login_device" && purpose !== "users_page") {
    return fail(400, "מטרת האימות אינה תקינה.");
  }

  const cooldownKey = `${userId}:${purpose}`;
  const nowMs = deps.nowMs();
  const last = deps.cooldown.get(cooldownKey) ?? 0;
  if (nowMs - last < START_COOLDOWN_MS) {
    const profile = await deps.loadProfile();
    return { status: 200, body: { ok: true, maskedPhone: maskIlMobile(profile?.phone), reused: true } };
  }
  deps.cooldown.set(cooldownKey, nowMs);

  let keepClaim = false;
  try {
    const profile = await deps.loadProfile();
    if (!profile) return fail(404, "הפרופיל לא נמצא.");

    const flagOn =
      purpose === "login_device" ? profile.otp_login_enabled : profile.otp_users_page_enabled;
    if (!flagOn) return fail(400, "אימות SMS אינו פעיל עבור פעולה זו.");

    const e164 = toE164IlMobile(profile.phone);
    if (!e164) return fail(400, "מספר הטלפון אינו תקין לשליחת SMS.");

    const recent = await deps.loadFreshChallenge(new Date(nowMs).toISOString());
    if (recent && shouldReuseOtpChallenge(recent.created_at, nowMs, START_COOLDOWN_MS)) {
      keepClaim = true;
      return { status: 200, body: { ok: true, maskedPhone: maskIlMobile(profile.phone), reused: true } };
    }

    const code = deps.newCode();
    const codeHash = await deps.hashCode(code);
    const saved = await deps.saveChallenge({
      user_id: userId,
      purpose,
      code_hash: codeHash,
      expires_at: new Date(nowMs + CODE_TTL_MS).toISOString(),
      attempts: 0,
      created_at: new Date(nowMs).toISOString(),
    });
    if (!saved) return fail(500, "יצירת קוד האימות נכשלה.");

    const stored = await deps.storedCodeHash();
    if (stored !== codeHash) {
      // Another isolate won the upsert; it sends the SMS for its own code.
      keepClaim = true;
      return { status: 200, body: { ok: true, maskedPhone: maskIlMobile(profile.phone), reused: true } };
    }

    const sent = await deps.sendSms(e164, buildOtpSmsMessage(code));
    if (!sent.ok) {
      await deps.deleteChallenge(codeHash);
      return fail(502, sent.error);
    }

    keepClaim = true;
    return { status: 200, body: { ok: true, maskedPhone: maskIlMobile(profile.phone) } };
  } finally {
    if (!keepClaim) deps.cooldown.delete(cooldownKey);
  }
}
