import { isImpersonating } from './impersonationStash'
import { supabase } from './supabase'

const LIVE_SITE_HOSTS = new Set(['yahpz.com', 'www.yahpz.com'])
const SIGN_IN_WAIT_MS = 1_000
const MAX_MESSAGE_CHARS = 1_000
const MAX_STACK_CHARS = 4_000

export type CrashReportBody = {
  errorName: string
  message: string
  stack: string
  page: string
  version: string
  browser: string
  viewingAs: boolean
}

let currentPage: string | null = null
let crashReported = false

/** The app keeps most screens at one address, so it says which screen is open. */
export function rememberCrashPage(page: string): void {
  currentPage = page
}

export function buildCrashReport(
  error: unknown,
  context: { page: string; version: string; browser: string; viewingAs: boolean },
): CrashReportBody {
  const isError = error instanceof Error
  return {
    errorName: isError ? error.name : 'Error',
    message: (isError ? error.message : String(error)).slice(0, MAX_MESSAGE_CHARS),
    stack: isError ? (error.stack ?? '').slice(0, MAX_STACK_CHARS) : '',
    ...context,
  }
}

/** Throws when the browser blocks site storage, which can also be why the page crashed. */
function readViewingAs(): boolean {
  try {
    return isImpersonating()
  } catch {
    return false
  }
}

/** The sign-in may need the network to refresh. The report must not wait long for it. */
async function readAccessToken(): Promise<string | null> {
  const signIn = supabase.auth
    .getSession()
    .then(({ data }) => data.session?.access_token ?? null)
    .catch(() => null)
  const giveUp = new Promise<null>((resolve) => setTimeout(() => resolve(null), SIGN_IN_WAIT_MS))
  return Promise.race([signIn, giveUp])
}

/**
 * Tells the site owner that the page crashed. Only on the live site, and it never throws.
 * One crash can raise several errors. Only a reload brings the page back, so the first counts.
 */
export async function reportCrash(error: unknown): Promise<void> {
  try {
    if (!LIVE_SITE_HOSTS.has(window.location.hostname) || crashReported) return
    crashReported = true
    const report = buildCrashReport(error, {
      page: currentPage ?? window.location.pathname,
      version: String(import.meta.env.VITE_APP_VERSION ?? ''),
      browser: navigator.userAgent,
      viewingAs: readViewingAs(),
    })
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string
    const accessToken = await readAccessToken()
    await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/crash-report`, {
      method: 'POST',
      // The person is about to reload the page. keepalive lets the report finish.
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        Authorization: `Bearer ${accessToken ?? anonKey}`,
      },
      body: JSON.stringify(report),
    })
  } catch {
    // The page has already crashed. A failed report must not add another error.
  }
}
