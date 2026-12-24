import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { Session, User } from '@supabase/supabase-js'
import {
  hasRedeemableInvite,
  isInviteRedeemInFlight,
  redeemStashedAuthToken,
  stashAuthTokenFromUrl,
} from './consumeAuthToken'
import {
  clearPasswordSetupIntent,
  getPasswordSetupReason,
  inviteLinkForOtherAccount,
  isSessionFromLink,
  markPasswordSetupRequired,
  reasonForRecoveryEvent,
  stripInviteLinkFromUrl,
  stripPasswordSetupFromUrl,
  type PasswordSetupReason,
} from './passwordSetup'
import {
  clearImpersonationStash,
  dropLeftoverImpersonation,
  forgetImpersonationOnAuthEvent,
  subscribeImpersonationChange,
} from './impersonationStash'
import { effectiveRoles } from './rolePreview'
import {
  ROLE_PREVIEW_CHANGE_EVENT,
  clearRolePreviewStash,
  readRolePreviewStash,
} from './rolePreviewStash'
import { parseAvailabilityStatus, type AvailabilityStatus } from './availability'
import { captureEvent, identifyPosthogUser, resetPosthogUser } from './posthog'
import { identifyDatadogUser, resetDatadogUser } from './datadog'
import { shouldClearInviteOnPasswordSignIn } from './adminUserStatus'
import { passwordStrengthError } from './passwordRules'
import {
  describePasswordUpdate,
  isPasswordAlreadySet,
  type PasswordUpdateResult,
} from './passwordUpdateResult'
import {
  ensureRememberSessionUntil,
  isRememberLoginEnabled,
  isRememberSessionExpired,
  restartRememberSession,
} from './rememberLogin'
import { clearPersonalVehiclePromptDismissed } from './personalVehiclePrompt'
import { supabase } from './supabase'

export type AppRole = 'admin' | 'shift_manager' | 'shift_lead' | 'responder' | 'super_admin'

export type Profile = {
  id: string
  full_name: string
  email: string
  callsign: string
  phone: string | null
  active: boolean
  must_change_password: boolean
  otp_login_enabled: boolean
  otp_users_page_enabled: boolean
  availability: AvailabilityStatus
  available_from: string | null
  volunteer_system_callsign: string | null
  availability_override_at: string | null
  lifetime_event_count: number
  lifetime_km: number
  lifetime_stats_updated_at: string | null
  /** Still registering (invite not finished). Read with the own profile. */
  invite_pending?: boolean
}

export type AuthState = {
  session: Session | null
  user: User | null
  profile: Profile | null
  roles: AppRole[]
  loading: boolean
  /** Session exists from invite/recovery link — must choose a password first. */
  passwordSetupReason: PasswordSetupReason | null
  /** Failed branded invite/recovery token exchange (shown on login). */
  authBootstrapError: string | null
  reloadProfile: () => Promise<void>
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  requestPasswordReset: (email: string) => Promise<{ error: string | null }>
  updatePassword: (password: string) => Promise<PasswordUpdateResult>
  /** User-initiated invite/recovery OTP redeem (anti-prefetch). */
  redeemInviteToken: () => Promise<{ error: string | null }>
  /** Leave the set-password gate after the success confirmation. */
  acknowledgePasswordSetup: () => void
  /**
   * Name of the registered account this browser is signed in to when an
   * invite link was opened here (it is someone else's invite). Null otherwise.
   */
  inviteLinkSignedInAs: string | null
  /** Sign out here only, keep the invite, and continue as the new member. */
  continueInviteAsNewUser: () => Promise<void>
  /** Drop the invite link and go back to the app as the signed-in account. */
  leaveInviteLink: () => void
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthState | null>(null)

const PROFILE_COLUMNS_BEFORE_VOLUNTEER_SYNC =
  'id, full_name, email, callsign, phone, active, must_change_password, otp_login_enabled, otp_users_page_enabled, availability, available_from, lifetime_event_count, lifetime_km, lifetime_stats_updated_at, invite_pending'
const PROFILE_COLUMNS = `${PROFILE_COLUMNS_BEFORE_VOLUNTEER_SYNC}, volunteer_system_callsign, availability_override_at`

/** Falls back to the older columns when the volunteer-sync migration is not live yet. */
async function loadProfileRow(userId: string) {
  const full = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).maybeSingle()
  if (!full.error) return full.data
  const older = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS_BEFORE_VOLUNTEER_SYNC)
    .eq('id', userId)
    .maybeSingle()
  return older.data
}

async function loadProfileAndRoles(userId: string) {
  const [profile, { data: roleRows }] = await Promise.all([
    loadProfileRow(userId),
    supabase.from('user_roles').select('role').eq('user_id', userId),
  ])

  const row = profile as (Profile & Record<string, unknown>) | null
  return {
    profile: row
      ? {
          ...row,
          otp_login_enabled: Boolean(row.otp_login_enabled),
          otp_users_page_enabled: Boolean(row.otp_users_page_enabled),
          availability: parseAvailabilityStatus(row.availability),
          available_from:
            typeof row.available_from === 'string' && row.available_from
              ? row.available_from
              : null,
          volunteer_system_callsign:
            typeof row.volunteer_system_callsign === 'string' ? row.volunteer_system_callsign : null,
          availability_override_at:
            typeof row.availability_override_at === 'string' ? row.availability_override_at : null,
          lifetime_event_count: Number(row.lifetime_event_count ?? 0),
          lifetime_km: Number(row.lifetime_km ?? 0),
          lifetime_stats_updated_at:
            typeof row.lifetime_stats_updated_at === 'string'
              ? row.lifetime_stats_updated_at
              : null,
          invite_pending:
            typeof row.invite_pending === 'boolean' ? row.invite_pending : undefined,
        }
      : null,
    roles: (roleRows ?? []).map((r) => r.role as AppRole),
  }
}

/** Prefer invite/recovery URL intent; otherwise arm from profile flag. */
function resolvePasswordSetupReason(
  profile: Profile | null,
): PasswordSetupReason | null {
  const fromStorage = getPasswordSetupReason()
  if (fromStorage === 'invite' || fromStorage === 'recovery') return fromStorage
  if (profile?.must_change_password) {
    markPasswordSetupRequired('admin_reset')
    return 'admin_reset'
  }
  return fromStorage
}

const SESSION_LOST_DURING_SETUP =
  'ההתחברות נותקה לפני בחירת הסיסמה. לחצו שוב על "המשך להגדרת סיסמה".'

/** Device class for invite diagnostics. No personal data. */
function clientHints() {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  return {
    android: /Android/i.test(ua),
    ios: /iPhone|iPad|iPod/i.test(ua),
    mobile: /Mobile/i.test(ua),
    webview: /; wv\)/.test(ua),
    in_app: /GSA\/|FBAN|FBAV|Instagram|WhatsApp/i.test(ua),
  }
}

type ApplySessionResult =
  | { kind: 'signed_out' }
  | {
      kind: 'ready'
      session: Session
      profile: Profile | null
      roles: AppRole[]
      passwordSetupReason: PasswordSetupReason | null
    }

/**
 * Load profile/roles and resolve the password gate BEFORE exposing the session
 * to the app — otherwise SIGNED_IN briefly unlocks the shell without the gate.
 */
async function prepareSession(
  session: Session,
  event?: string,
): Promise<ApplySessionResult> {
  const loaded = await loadProfileAndRoles(session.user.id)
  if (loaded.profile && loaded.profile.active === false) {
    clearPasswordSetupIntent()
    await supabase.auth.signOut()
    return { kind: 'signed_out' }
  }

  let reason: PasswordSetupReason | null
  if (event === 'PASSWORD_RECOVERY') {
    reason = reasonForRecoveryEvent(getPasswordSetupReason())
    markPasswordSetupRequired(reason)
  } else {
    reason = resolvePasswordSetupReason(loaded.profile)
  }

  let profile = loaded.profile
  // Invite redeem also creates a session, but it does not pass SIGNED_IN
  // while a setup reason is set. A password sign-in does.
  if (
    event === 'SIGNED_IN' &&
    shouldClearInviteOnPasswordSignIn(profile, reason)
  ) {
    const cleared = await clearInviteRegistration(session.user.id)
    if (cleared && profile) profile = { ...profile, invite_pending: false }
  }

  return {
    kind: 'ready',
    session,
    profile,
    roles: loaded.roles,
    passwordSetupReason: reason,
  }
}

/**
 * Does an admin's password still have to be replaced? Read from the database: a
 * reset link hides the reason, and another tab may have finished already. When
 * the answer cannot be read, the current password is not accepted.
 */
async function mustReplacePassword(): Promise<boolean> {
  const userId = (await supabase.auth.getSession()).data.session?.user?.id
  if (!userId) return true
  const { data } = await supabase
    .from('profiles')
    .select('must_change_password')
    .eq('id', userId)
    .maybeSingle()
  return data?.must_change_password !== false
}

/** Drop the invite marker once registration is done. Returns false if the row did not change. */
async function clearInviteRegistration(userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('profiles')
    .update({
      invite_pending: false,
      invite_token: null,
      invite_token_expires_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', userId)
    .select('id')
  if (error || !data?.length) {
    console.error('[invite] clear pending failed', error?.message ?? 'no row')
    return false
  }
  return true
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [roles, setRoles] = useState<AppRole[]>([])
  const [loading, setLoading] = useState(true)
  const [passwordSetupReason, setPasswordSetupReason] = useState<PasswordSetupReason | null>(
    () => getPasswordSetupReason(),
  )
  const [authBootstrapError, setAuthBootstrapError] = useState<string | null>(null)
  // The auth listener is registered once; it reads the live session from here.
  const sessionRef = useRef<Session | null>(null)
  useEffect(() => {
    sessionRef.current = session
  }, [session])

  useEffect(() => {
    let mounted = true

    void (async () => {
      // Stash token only — never verifyOtp on load (email scanners burn OTPs).
      stashAuthTokenFromUrl()
      if (!mounted) return

      const { data } = await supabase.auth.getSession()
      if (!mounted) return

      const setupIntent = getPasswordSetupReason()
      if (
        data.session?.user &&
        !setupIntent &&
        isRememberLoginEnabled() &&
        isRememberSessionExpired()
      ) {
        await supabase.auth.signOut({ scope: 'local' })
        if (!mounted) return
        setSession(null)
        setProfile(null)
        setRoles([])
        setPasswordSetupReason(null)
        setLoading(false)
        return
      }

      if (data.session?.user && isRememberLoginEnabled()) {
        ensureRememberSessionUntil()
      }

      if (data.session?.user) {
        dropLeftoverImpersonation(data.session.user.id)
        const prepared = await prepareSession(data.session)
        if (!mounted) return
        if (prepared.kind === 'signed_out') {
          setSession(null)
          setProfile(null)
          setRoles([])
          setPasswordSetupReason(null)
        } else {
          setProfile(prepared.profile)
          setRoles(prepared.roles)
          setPasswordSetupReason(prepared.passwordSetupReason)
          setSession(prepared.session)
        }
      } else {
        setPasswordSetupReason(getPasswordSetupReason())
      }
      setLoading(false)
    })()

    const { data: sub } = supabase.auth.onAuthStateChange(async (event, next) => {
      forgetImpersonationOnAuthEvent(event)

      // redeemInviteToken adopts the verified session itself. Reading the
      // database from here, inside verifyOtp's callback, could stall it.
      if (isInviteRedeemInFlight()) return

      if (event === 'PASSWORD_RECOVERY') {
        markPasswordSetupRequired(reasonForRecoveryEvent(getPasswordSetupReason()))
      }

      if (!next?.user) {
        // A session that disappears while the member is choosing a password
        // must not silently put the "continue" button back.
        if (sessionRef.current && getPasswordSetupReason()) {
          console.error('[invite] session lost during password setup', { event })
          captureEvent('invite_session_lost', { event, ...clientHints() })
          setAuthBootstrapError(SESSION_LOST_DURING_SETUP)
        }
        setSession(null)
        setProfile(null)
        setRoles([])
        // Do not clear password-setup intent on SIGNED_OUT. Invite verifyOtp
        // signs out any prior session first; clearing here dropped users on the
        // normal login screen (especially in a clean/incognito browser).
        setLoading(false)
        return
      }

      // A cap left from an earlier login must not end the link's new session.
      if (isSessionFromLink(next)) restartRememberSession()

      if (
        event !== 'PASSWORD_RECOVERY' &&
        isRememberLoginEnabled() &&
        isRememberSessionExpired()
      ) {
        await supabase.auth.signOut({ scope: 'local' })
        return
      }

      const prepared = await prepareSession(next, event)
      if (prepared.kind === 'signed_out') {
        setSession(null)
        setProfile(null)
        setRoles([])
        setPasswordSetupReason(null)
        setLoading(false)
        return
      }

      setProfile(prepared.profile)
      setRoles(prepared.roles)

      // SIGNED_IN / INITIAL_SESSION / PASSWORD_RECOVERY: adopt gate.
      // USER_UPDATED after updatePassword may arm admin_reset but must not
      // clear an in-flight confirmation when storage was already cleared.
      if (
        event === 'PASSWORD_RECOVERY' ||
        event === 'SIGNED_IN' ||
        event === 'INITIAL_SESSION'
      ) {
        setPasswordSetupReason(prepared.passwordSetupReason)
      } else if (prepared.passwordSetupReason) {
        setPasswordSetupReason(prepared.passwordSetupReason)
      }

      // Expose session only after gate reason is decided.
      setSession(prepared.session)
      setLoading(false)
    })

    return () => {
      mounted = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const [impersonationTick, setImpersonationTick] = useState(0)
  const [rolePreviewTick, setRolePreviewTick] = useState(0)
  useEffect(() => subscribeImpersonationChange(() => setImpersonationTick((n) => n + 1)), [])
  useEffect(() => {
    const onChange = () => setRolePreviewTick((n) => n + 1)
    window.addEventListener(ROLE_PREVIEW_CHANGE_EVENT, onChange)
    return () => window.removeEventListener(ROLE_PREVIEW_CHANGE_EVENT, onChange)
  }, [])

  const visibleRoles = useMemo(
    () => effectiveRoles(roles, readRolePreviewStash()?.role ?? null),
    [roles, rolePreviewTick],
  )

  useEffect(() => {
    if (loading) return
    if (!session?.user) return
    identifyPosthogUser({
      userId: session.user.id,
      email: profile?.email,
      name: profile?.full_name,
      callsign: profile?.callsign,
      roles: visibleRoles,
    })
    identifyDatadogUser({ userId: session.user.id, roles: visibleRoles })
  }, [loading, session, profile, visibleRoles, impersonationTick, rolePreviewTick])

  const signIn = useCallback(async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      const badCredentials = /invalid login credentials/i.test(error.message)
      return {
        error: badCredentials
          ? 'הדוא״ל או הסיסמה שגויים. נסו שוב.'
          : 'הכניסה נכשלה. בדקו את החיבור ונסו שוב.',
      }
    }

    // A fresh sign-in is its own account, never a "view as" left by someone else.
    clearImpersonationStash()

    // Arm the gate immediately (do not wait for onAuthStateChange ordering).
    if (data.session) {
      const prepared = await prepareSession(data.session, 'SIGNED_IN')
      if (prepared.kind === 'signed_out') {
        return { error: 'החשבון אינו פעיל. פנו למנהל המערכת.' }
      }
      setProfile(prepared.profile)
      setRoles(prepared.roles)
      setPasswordSetupReason(prepared.passwordSetupReason)
      setSession(prepared.session)
    }

    return { error: null }
  }, [])

  const requestPasswordReset = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/?set_password=1`,
    })
    return { error: error ? 'שליחת הקישור נכשלה. בדקו את החיבור ונסו שוב.' : null }
  }, [])

  const updatePassword = useCallback(async (password: string) => {
    const strengthError = passwordStrengthError(password)
    if (strengthError) return { error: strengthError, alreadySet: false }

    const { data: updated, error } = await supabase.auth.updateUser({ password })
    const mustReplaceCurrent = isPasswordAlreadySet(error) && (await mustReplacePassword())
    const result = describePasswordUpdate(error, mustReplaceCurrent)
    if (result.error) return result

    // updateUser already has the user. A follow-up getUser() can miss the
    // session that was just rotated, and then the invite flag never clears.
    const userId =
      updated.user?.id ??
      (await supabase.auth.getSession()).data.session?.user?.id ??
      null
    if (userId) {
      await supabase.rpc('clear_must_change_password')
      const cleared = await clearInviteRegistration(userId)
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              must_change_password: false,
              invite_pending: cleared ? false : prev.invite_pending,
            }
          : prev,
      )
    }

    // Clear durable intent + URL so refresh cannot reopen the gate; keep React
    // reason until acknowledgePasswordSetup so the confirmation screen can show.
    clearPasswordSetupIntent()
    stripPasswordSetupFromUrl()
    return result
  }, [])

  const redeemInviteToken = useCallback(async () => {
    setAuthBootstrapError(null)
    const result = await redeemStashedAuthToken()
    if (result.error !== null) {
      console.error('[invite] redeem failed', {
        reason: result.reason,
        otpType: result.otpType,
        clockAheadS: result.clockAheadS,
      })
      captureEvent('invite_redeem_failed', {
        reason: result.reason,
        otp_type: result.otpType,
        clock_ahead_s: result.clockAheadS,
        ...clientHints(),
      })
      setAuthBootstrapError(result.error)
      setPasswordSetupReason(getPasswordSetupReason())
      return { error: result.error }
    }
    clearImpersonationStash()
    restartRememberSession()
    // Adopt the session verifyOtp returned. Do not read it back from storage:
    // a session that is not there yet (or no longer) left the button silently.
    const prepared = await prepareSession(result.session)
    if (prepared.kind === 'signed_out') {
      setSession(null)
      setProfile(null)
      setRoles([])
      setPasswordSetupReason(null)
      return { error: 'החשבון אינו פעיל. פנו למנהל המערכת.' }
    }
    captureEvent('invite_redeemed', clientHints())
    setProfile(prepared.profile)
    setRoles(prepared.roles)
    setPasswordSetupReason(prepared.passwordSetupReason)
    setSession(prepared.session)
    return { error: null }
  }, [])

  const acknowledgePasswordSetup = useCallback(() => {
    clearPasswordSetupIntent()
    stripPasswordSetupFromUrl()
    setPasswordSetupReason(null)
  }, [])

  const inviteLinkSignedInAs = inviteLinkForOtherAccount({
    reason: passwordSetupReason,
    signedIn: Boolean(session),
    invitePending: profile?.invite_pending,
    hasInviteLink: hasRedeemableInvite(),
  })
    ? profile?.full_name?.trim() || profile?.email || ''
    : null

  const continueInviteAsNewUser = useCallback(async () => {
    // Intentional: not a "session lost during setup". This browser only; the
    // account's other devices stay signed in. The invite stays stashed.
    sessionRef.current = null
    setAuthBootstrapError(null)
    await supabase.auth.signOut({ scope: 'local' })
    setSession(null)
    setProfile(null)
    setRoles([])
  }, [])

  const leaveInviteLink = useCallback(() => {
    clearPasswordSetupIntent()
    stripInviteLinkFromUrl()
    setPasswordSetupReason(null)
  }, [])

  const signOut = useCallback(async () => {
    clearPersonalVehiclePromptDismissed()
    clearImpersonationStash()
    clearRolePreviewStash()
    clearPasswordSetupIntent()
    setPasswordSetupReason(null)
    resetPosthogUser()
    resetDatadogUser()
    // This device only. A global sign-out would also end the member's other
    // devices (and the App Review reviewer's session on the shared demo account).
    await supabase.auth.signOut({ scope: 'local' })
  }, [])

  const reloadProfile = useCallback(async () => {
    const userId = session?.user?.id
    if (!userId) return
    const loaded = await loadProfileAndRoles(userId)
    setProfile(loaded.profile)
    setRoles(loaded.roles)
  }, [session?.user?.id])

  const value = useMemo<AuthState>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      roles: visibleRoles,
      loading,
      passwordSetupReason,
      authBootstrapError,
      reloadProfile,
      signIn,
      requestPasswordReset,
      updatePassword,
      redeemInviteToken,
      acknowledgePasswordSetup,
      inviteLinkSignedInAs,
      continueInviteAsNewUser,
      leaveInviteLink,
      signOut,
    }),
    [
      session,
      profile,
      visibleRoles,
      loading,
      passwordSetupReason,
      authBootstrapError,
      reloadProfile,
      signIn,
      requestPasswordReset,
      updatePassword,
      redeemInviteToken,
      acknowledgePasswordSetup,
      inviteLinkSignedInAs,
      continueInviteAsNewUser,
      leaveInviteLink,
      signOut,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
