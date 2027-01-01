import { useEffect, useMemo, useRef, useState } from 'react'
import { AuthProvider, useAuth } from './lib/auth'
import { useIsDesktop } from './lib/useMediaQuery'
import { StandaloneShell } from './components/shell/StandaloneShell'
import { AppShell, NAV_ICONS, SUPER_ADMIN_NAV_ICON, type AppView, type NavEntry } from './components/shell/AppShell'
import { fetchNavAttention, type NavAttention } from './lib/navAttention'
import { applyNavClick } from './lib/navReset'
import { shouldShowSecurityBadge } from './lib/securityBadge'
import { AdminSegmentBar } from './components/admin/AdminSegmentBar'
import { EmptyState } from './components/ui/EmptyState'
import { EventListSkeleton, Skeleton } from './components/ui/Skeleton'
import { ToastProvider } from './components/ui/Toast'
import { Button } from './components/ui/Button'
import { AlertDialog } from './components/ui/AlertDialog'
import { PersonalVehiclePrompt } from './components/profile/PersonalVehiclePrompt'
import { OtpGate } from './components/otp/OtpGate'
import { MandatoryDocumentGate } from './components/documents/MandatoryDocumentGate'
import { usePendingDocuments } from './components/documents/usePendingDocuments'
import { shouldBlockForDocuments } from './lib/documents/pendingDocuments'
import { ShieldAlert } from 'lucide-react'
import {
  ADMIN_MOBILE_HUB_VIEWS,
  ADMIN_SEGMENTS,
  isAdminSegment,
} from './lib/adminSegments'
import { reportsNavPlacement } from './lib/reports/access'
import { defaultHomeView } from './lib/defaultHomeView'
import { SHIFT_LEAD_NAV_SECTION, isSidebarCreateEventCurrent } from './lib/sidebarCreate'
import { discardAbandonedEmptyEventIfAny } from './lib/eventForm'
import { AdminDocumentsPage } from './pages/AdminDocumentsPage'
import { MyDocumentsPage } from './pages/MyDocumentsPage'
import { AdminListsPage } from './pages/AdminListsPage'
import { SETTINGS_BOT_KEY, type SettingsPaneKey } from './lib/settingsPanes'
import { AdminUsersPage } from './pages/AdminUsersPage'
import { UsersMapPage } from './pages/UsersMapPage'
import { FuelQuarterPage } from './pages/FuelQuarterPage'
import { ReportsPage } from './pages/ReportsPage'
import { CockpitPage } from './pages/CockpitPage'
import { PersonalFilePage } from './pages/PersonalFilePage'
import type { PersonalFileOrigin } from './lib/personalFileBackLink'
import { PersonalFilesListPage } from './pages/PersonalFilesListPage'
import { usePersonalFileAccess } from './lib/usePersonalFileAccess'
import { EventDetailPage } from './pages/EventDetailPage'
import { EventFormPage } from './pages/EventFormPage'
import { EventsPage } from './pages/EventsPage'
import { LoginPage } from './pages/LoginPage'
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage'
import { AndroidDownloadPage } from './pages/AndroidDownloadPage'
import { IosDownloadPage } from './pages/IosDownloadPage'
import { DeleteDataPage } from './pages/DeleteDataPage'
import { SupportPage } from './pages/SupportPage'
import { ProfilePage } from './pages/ProfilePage'
import { LiveTrackPage } from './pages/LiveTrackPage'
import { parseTrackTokenFromSearch } from './lib/liveTrack'
import { ResponderFillPage } from './pages/ResponderFillPage'
import { ShiftDetailPage } from './pages/ShiftDetailPage'
import { ShiftFormPage } from './pages/ShiftFormPage'
import { ShiftsPage } from './pages/ShiftsPage'
import { ContactsPage } from './pages/ContactsPage'
import { SearchPage } from './pages/SearchPage'
import type { SearchPageLink } from './components/search/SearchCombobox'
import { SearchWindow } from './components/search/SearchWindow'
import { handOffPrepared, type PreparedQuery } from './lib/search/prepareQuery'
import { searchRoleFor, searchShortcutsFor } from './lib/search/searchRole'
import type { PersonHit } from './lib/smartSearchApi'
import { FeedbackBoardPage } from './pages/FeedbackBoardPage'
import { EventLocationsPage } from './pages/EventLocationsPage'
import { EventAuditPage } from './pages/EventAuditPage'
import { IosDevicesAdminPage } from './pages/IosDevicesAdminPage'
import { HighwayJunctionsPage } from './pages/HighwayJunctionsPage'
import { canManageFeedbackInbox } from './lib/userFeedback'
import { canAccessSuperAdminNav } from './lib/superAdminAccess'
import { isImpersonating, subscribeImpersonationChange } from './lib/impersonationStash'
import { ROLE_PREVIEW_CHANGE_EVENT, isRolePreviewing } from './lib/rolePreviewStash'
import { usePresenceHeartbeat } from './lib/usePresenceHeartbeat'
import { usePrelaunchGate } from './lib/usePrelaunchGate'
import { PrelaunchGatePage } from './pages/PrelaunchGatePage'
import { useCobrowse } from './lib/useCobrowse'
import { fetchOtpStatus } from './lib/phoneOtp'
import { loginOtpCheck, loginOtpGateKey, resolveOtpGate } from './lib/loginOtpGate'
import { clearOpenAdminUserForm } from './lib/adminUserFormOpen'
import {
  clearPostLoginFill,
  consumeFillEventTarget,
  parseFillTokenFromSearch,
  stashPostLoginFill,
} from './lib/fillTokenIntent'
import { loadFillByToken } from './lib/responderFillToken'
import { captureAppPageview } from './lib/posthog'
import { startDatadogView } from './lib/datadog'
import { rememberCrashPage } from './lib/crashReport'
import { appAnalyticsPath } from './lib/posthogAppPath'
import { ANDROID_DOWNLOAD_PATH, isAndroidDownloadPath } from './lib/androidDownload'
import { isIosDownloadPath } from './lib/iosDownload'
import { takePostLoginPath } from './lib/postLoginPath'
import {
  canSeeMissingKmAlert,
  fetchEventIdsMissingLeadKm,
  missingKmAlertMessage,
  readMissingKmPopupDismissed,
  shouldShowMissingKmAlert,
  writeMissingKmPopupDismissed,
} from './lib/missingKmAlert'
import { isDeleteDataPath } from './lib/deleteDataPage'
import { isSupportPath } from './lib/supportPage'
import { verifyPrivacyPageAccess } from './lib/privacyPageAccess'
import { isPrivacyPath, parsePrivacyTokenFromSearch } from './lib/privacyPageToken'
import {
  applyAppUrl,
  isAllowedAppView,
  parseAppPath,
  readBootRoute,
  shouldSyncAppUrl,
  type EventSurface,
  type ShiftSurface,
} from './lib/appRoute'
import { isOAuthAuthorizePath, parseOAuthAuthorizeRequest } from './lib/partnerOAuth'
import { OAuthAuthorizePage } from './pages/OAuthAuthorizePage'
import { OnShiftBar } from './components/shifts/OnShiftBar'
import { shouldOpenShiftScreen, showBar, useCurrentShift, useMinuteClock } from './lib/currentShift'
import { shiftWindowPhase } from './lib/shiftWindow'

function readWindowBoot() {
  if (typeof window === 'undefined') {
    return {
      view: null as AppView | null,
      eventSurface: { kind: 'list' } as EventSurface,
      shiftSurface: { kind: 'list' } as ShiftSurface,
      cockpitEventId: undefined as string | undefined,
      personalFileSubjectId: undefined as string | undefined,
      searchQuery: undefined as string | undefined,
      legalPage: null as 'privacy' | 'android' | 'ios' | 'delete_data' | 'support' | null,
    }
  }
  return readBootRoute(window.location.pathname, window.location.search)
}

function Gate() {
  const { session, loading, roles, passwordSetupReason, user, profile } = useAuth()
  const isDesktop = useIsDesktop()
  const boot = useRef(readWindowBoot()).current
  const trackToken = useRef(
    typeof window === 'undefined' ? null : parseTrackTokenFromSearch(window.location.search),
  ).current
  const homeAdoptedRef = useRef(false)
  const [view, setView] = useState<AppView | null>(boot.view)
  const [legalPage, setLegalPage] = useState<'privacy' | 'android' | 'ios' | 'delete_data' | 'support' | null>(boot.legalPage)
  const [eventSurface, setEventSurface] = useState<EventSurface>(boot.eventSurface)
  const [shiftSurface, setShiftSurface] = useState<ShiftSurface>(boot.shiftSurface)
  const [sectionReset, setSectionReset] = useState(0)
  const [eventCreateNonce, setEventCreateNonce] = useState(0)
  const [cockpitEventId, setCockpitEventId] = useState<string | undefined>(boot.cockpitEventId)
  const [personalFileOrigin, setPersonalFileOrigin] = useState<PersonalFileOrigin | undefined>(undefined)
  const [personalFileSubjectId, setPersonalFileSubjectId] = useState<string | undefined>(
    boot.personalFileSubjectId,
  )
  const [searchQuery, setSearchQuery] = useState<string | undefined>(boot.searchQuery)
  const [searchWindowOpen, setSearchWindowOpen] = useState(false)
  // An old report picked in the search window opens on /search.
  const [searchReportFk, setSearchReportFk] = useState<string | null>(null)
  // A person picked in search, for a role without the users page, opens אנשי קשר on them.
  const [contactsQuery, setContactsQuery] = useState<string | undefined>()
  // A search result opens this user's edit dialog on משתמשים.
  const [editUserId, setEditUserId] = useState<string | undefined>()
  const [navAttention, setNavAttention] = useState<NavAttention>({
    mineEvents: false,
    myShifts: false,
    openFeedback: false,
  })
  const [loginOtp, setLoginOtp] = useState<
    | { state: 'idle' }
    | { state: 'checking' }
    | { state: 'required'; maskedPhone: string | null; autoSend: boolean }
    | { state: 'ok' }
  >({ state: 'idle' })
  const [superAdminChrome, setSuperAdminChrome] = useState(() => ({
    impersonating: isImpersonating(),
    previewing: isRolePreviewing(),
  }))
  const [tokenFill, setTokenFill] = useState<
    | { status: 'idle' }
    | { status: 'checking' }
    | { status: 'ready'; fillToken: string; eventId: string; responderId?: string }
    | { status: 'blocked'; message: string }
  >({ status: 'idle' })
  const [fillBootDone, setFillBootDone] = useState(false)
  const [privacyGate, setPrivacyGate] = useState<
    | { status: 'idle' }
    | { status: 'checking' }
    | { status: 'embedded' }
  >({ status: 'idle' })
  const [listsPane, setListsPane] = useState<SettingsPaneKey | undefined>()

  // Resolve ?fill_token=… before requiring login (scoped fill link).
  useEffect(() => {
    const token = parseFillTokenFromSearch(window.location.search)
    if (!token) {
      setFillBootDone(true)
      return
    }

    let active = true
    setTokenFill({ status: 'checking' })
    loadFillByToken(token)
      .then((result) => {
        if (!active) return
        if (result.ok) {
          setTokenFill({
            status: 'ready',
            fillToken: token,
            eventId: result.context.eventId,
            responderId: (result.context as { responderId?: string }).responderId,
          })
        } else if (result.code === 'shift_born' && result.eventId) {
          // A shared shift report has no per-person link: open it after login.
          stashPostLoginFill(result.eventId)
          setTokenFill({ status: 'idle' })
        } else {
          if (result.eventId) stashPostLoginFill(result.eventId)
          setTokenFill({
            status: 'blocked',
            message: result.error,
          })
        }
        setFillBootDone(true)
      })
      .catch(() => {
        if (!active) return
        setTokenFill({
          status: 'blocked',
          message: 'קישור הדיווח אינו תקין או שפג תוקפו.',
        })
        setFillBootDone(true)
      })

    return () => {
      active = false
    }
  }, [])

  // App-minted HMAC on /privacy?t=… — show the policy without a second login.
  useEffect(() => {
    if (!isPrivacyPath(window.location.pathname)) {
      setPrivacyGate({ status: 'idle' })
      return
    }
    const token = parsePrivacyTokenFromSearch(window.location.search)
    if (!token) {
      setPrivacyGate({ status: 'idle' })
      return
    }

    let active = true
    setPrivacyGate({ status: 'checking' })
    verifyPrivacyPageAccess(token)
      .then((ok) => {
        if (!active) return
        if (ok) {
          setLegalPage('privacy')
          setPrivacyGate({ status: 'embedded' })
        } else {
          setPrivacyGate({ status: 'idle' })
        }
      })
      .catch(() => {
        if (!active) return
        setPrivacyGate({ status: 'idle' })
      })

    return () => {
      active = false
    }
  }, [])

  // After login (+ OTP), open fill from ?fill_event= or stashed post-login intent.
  const fillReturnApplied = useRef(false)
  useEffect(() => {
    if (!session || passwordSetupReason || !fillBootDone) return
    if (profile?.otp_login_enabled && loginOtp.state !== 'ok') return
    if (!profile?.otp_login_enabled && loginOtp.state !== 'ok' && loginOtp.state !== 'idle') return
    if (fillReturnApplied.current) return

    // Logged-in user opening a valid fill_token for themselves.
    if (tokenFill.status === 'ready' && user) {
      if (tokenFill.responderId && tokenFill.responderId !== user.id) {
        fillReturnApplied.current = true
        setTokenFill({
          status: 'blocked',
          message: 'אין לך הרשאה לצפות באירוע זה או שהאירוע אינו קיים.',
        })
        return
      }
      fillReturnApplied.current = true
      clearPostLoginFill()
      setView('mine')
      setEventSurface({ kind: 'fill', eventId: tokenFill.eventId, returnTo: 'list' })
      setTokenFill({ status: 'idle' })
      return
    }

    const target = consumeFillEventTarget(window.location.search)
    if (!target) return
    fillReturnApplied.current = true
    setView('mine')
    setEventSurface({ kind: 'fill', eventId: target, returnTo: 'list' })
  }, [
    session,
    passwordSetupReason,
    loginOtp.state,
    profile?.otp_login_enabled,
    user,
    tokenFill,
    fillBootDone,
  ])

  const isAdmin = roles.includes('admin')
  const isSuperAdmin = canManageFeedbackInbox(roles)
  const showSuperAdminNav = canAccessSuperAdminNav({
    roles,
    impersonating: superAdminChrome.impersonating,
    previewing: superAdminChrome.previewing,
  })
  const manages =
    isAdmin || roles.includes('shift_lead') || roles.includes('super_admin')
  const responds = roles.includes('responder')
  // Leads also go on events — same personal list/fill surface, not only the responder role.
  const hasMineList = responds || roles.includes('shift_lead')
  const fallbackView: AppView = defaultHomeView({ manages, hasMineList, isAdmin })
  const personalFileAccess = usePersonalFileAccess(session ? (user?.id ?? null) : null)
  const canManagePersonalFiles = personalFileAccess === 'allowed'
  const personalFileCheckPending = (view === 'personal_file' || view === 'personal_files') && personalFileAccess === 'loading'

  const [missingKmPopup, setMissingKmPopup] = useState<{ count: number } | null>(null)
  /** אירועים shows only the events the missing-ק״מ alert counts, until the full list is chosen. */
  const [missingKmOnly, setMissingKmOnly] = useState(false)
  const viewerId = user?.id

  // Another person, or another screen (a menu click, browser Back), starts from the full list.
  const onEventsView = (view ?? fallbackView) === 'events'
  useEffect(() => {
    if (!onEventsView) setMissingKmOnly(false)
  }, [onEventsView])
  useEffect(() => {
    setMissingKmOnly(false)
  }, [viewerId])

  // Mandatory signing comes first: the other login prompts wait until it is clear.
  const signingUserId =
    session && loginOtp.state === 'ok' && !passwordSetupReason ? (viewerId ?? null) : null
  const { pending: pendingDocuments, dismiss: dismissPendingDocument } =
    usePendingDocuments(signingUserId)
  const documentsBlocking = shouldBlockForDocuments(pendingDocuments ?? null)
  const documentsClear = pendingDocuments !== undefined && !documentsBlocking

  useEffect(() => {
    if (!documentsClear) return
    if (!session || !viewerId || loginOtp.state !== 'ok' || passwordSetupReason) return
    if (!canSeeMissingKmAlert(roles) || readMissingKmPopupDismissed()) return
    let active = true
    fetchEventIdsMissingLeadKm(viewerId).then((ids) => {
      if (!active || ids === null || !shouldShowMissingKmAlert(ids.length)) return
      setMissingKmPopup({ count: ids.length })
    })
    return () => {
      active = false
    }
  }, [documentsClear, session, viewerId, loginOtp.state, passwordSetupReason, roles])

  useEffect(() => {
    const sync = () =>
      setSuperAdminChrome({
        impersonating: isImpersonating(),
        previewing: isRolePreviewing(),
      })
    const unsubscribeImpersonation = subscribeImpersonationChange(sync)
    window.addEventListener(ROLE_PREVIEW_CHANGE_EVENT, sync)
    return () => {
      unsubscribeImpersonation()
      window.removeEventListener(ROLE_PREVIEW_CHANGE_EVENT, sync)
    }
  }, [])

  useEffect(() => {
    if (
      !shouldSyncAppUrl({
        trackToken: Boolean(trackToken),
        oauthPath: isOAuthAuthorizePath(window.location.pathname),
        passwordSetup: Boolean(passwordSetupReason),
        fillTokenOwnsUrl:
          !session && (tokenFill.status === 'checking' || tokenFill.status === 'ready'),
        privacyChecking: privacyGate.status === 'checking',
      })
    ) {
      return
    }

    if (
      legalPage === 'android' ||
      legalPage === 'ios' ||
      legalPage === 'privacy' ||
      legalPage === 'delete_data' ||
      legalPage === 'support'
    ) {
      applyAppUrl(window.history, window.location, {
        view: view ?? fallbackView,
        eventSurface,
        shiftSurface,
        cockpitEventId,
        personalFileSubjectId,
        legalPage,
      })
      return
    }

    if (!session || loginOtp.state !== 'ok') return
    if (personalFileCheckPending) return

    const nextView =
      view &&
      isAllowedAppView(view, {
        manages,
        hasMineList,
        isAdmin,
        isSuperAdmin,
        canManagePersonalFiles,
      })
        ? view
        : fallbackView
    const adoptHome = !homeAdoptedRef.current
    applyAppUrl(
      window.history,
      window.location,
      {
        view: nextView,
        eventSurface,
        shiftSurface,
        cockpitEventId: nextView === 'cockpit' ? cockpitEventId : undefined,
        personalFileSubjectId: nextView === 'personal_file' ? personalFileSubjectId : undefined,
        searchQuery: nextView === 'search' ? searchQuery : undefined,
        legalPage: null,
      },
      { adoptHome },
    )
    homeAdoptedRef.current = true
  }, [
    trackToken,
    passwordSetupReason,
    session,
    tokenFill.status,
    privacyGate.status,
    legalPage,
    view,
    eventSurface,
    shiftSurface,
    cockpitEventId,
    personalFileSubjectId,
    personalFileCheckPending,
    canManagePersonalFiles,
    searchQuery,
    loginOtp.state,
    manages,
    hasMineList,
    isAdmin,
    isSuperAdmin,
    fallbackView,
  ])

  useEffect(() => {
    function onPop() {
      // Back / Forward leaves the open form like a nav click does.
      void discardAbandonedEmptyEventIfAny()
      const parsed = parseAppPath(window.location.pathname, window.location.search)
      if (parsed.kind === 'android') {
        setLegalPage('android')
        return
      }
      if (parsed.kind === 'ios') {
        setLegalPage('ios')
        return
      }
      if (parsed.kind === 'delete_data') {
        setLegalPage('delete_data')
        return
      }
      if (parsed.kind === 'support') {
        setLegalPage('support')
        return
      }
      if (parsed.kind === 'privacy') {
        setLegalPage('privacy')
        return
      }
      setLegalPage(null)
      if (parsed.kind === 'oauth') return
      if (parsed.kind === 'app') {
        if (parsed.state.view !== 'users') clearOpenAdminUserForm()
        setView(parsed.state.view)
        setEventSurface(parsed.state.eventSurface)
        setShiftSurface(parsed.state.shiftSurface)
        setCockpitEventId(parsed.state.cockpitEventId)
        setPersonalFileSubjectId(parsed.state.personalFileSubjectId)
        if (parsed.state.view !== 'personal_file') setPersonalFileOrigin(undefined)
        setSearchQuery(parsed.state.searchQuery)
        setSearchWindowOpen(false)
        setSearchReportFk(null)
        setContactsQuery(undefined)
        setEditUserId(undefined)
        return
      }
      setCockpitEventId(undefined)
      setPersonalFileSubjectId(undefined)
      setSearchQuery(undefined)
      setEventSurface({ kind: 'list' })
      setShiftSurface({ kind: 'list' })
      clearOpenAdminUserForm()
      setView(null)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  function openAndroidDownload() {
    // The URL sync skips "/", so without its own entry the phone's Back leaves the site from sign-in.
    if (!isAndroidDownloadPath(window.location.pathname)) {
      window.history.pushState(window.history.state, '', ANDROID_DOWNLOAD_PATH)
    }
    setLegalPage('android')
  }

  function requestIosLogin() {
    setLegalPage(null)
  }

  useEffect(() => {
    if (!session || legalPage) return
    const path = takePostLoginPath()
    if (!path) return
    if (isIosDownloadPath(path)) {
      setLegalPage('ios')
      if (window.location.pathname.replace(/\/+$/, '') !== path.replace(/\/+$/, '')) {
        window.history.replaceState(null, '', path)
      }
    }
  }, [session, legalPage])

  function closeLegalPage() {
    if (
      isAndroidDownloadPath(window.location.pathname) ||
      isIosDownloadPath(window.location.pathname) ||
      isDeleteDataPath(window.location.pathname) ||
      isSupportPath(window.location.pathname) ||
      isPrivacyPath(window.location.pathname)
    ) {
      window.history.back()
      return
    }
    setLegalPage(null)
  }

  // Refresh attention when returning to list surfaces after fill/save.
  const attentionRefreshKey = `${eventSurface.kind}:${shiftSurface.kind}:${view}`

  useEffect(() => {
    if (!user || (!hasMineList && !isSuperAdmin)) {
      setNavAttention({ mineEvents: false, myShifts: false, openFeedback: false })
      return
    }

    let active = true
    fetchNavAttention(user.id, { feedbackInbox: isSuperAdmin })
      .then((next) => {
        if (active) setNavAttention(next)
      })
      .catch(() => {
        // Fail closed — no dots if the check cannot run.
        if (active) setNavAttention({ mineEvents: false, myShifts: false, openFeedback: false })
      })

    return () => {
      active = false
    }
  }, [hasMineList, isSuperAdmin, user, attentionRefreshKey])

  const analyticsPath = useMemo(
    () =>
      appAnalyticsPath({
        loading:
          loading ||
          !fillBootDone ||
          tokenFill.status === 'checking' ||
          privacyGate.status === 'checking',
        signedIn: Boolean(session),
        passwordSetup: Boolean(passwordSetupReason),
        tokenFill: tokenFill.status === 'idle' ? 'idle' : tokenFill.status,
        tokenEventId: tokenFill.status === 'ready' ? tokenFill.eventId : undefined,
        tracking: Boolean(trackToken),
        otp: loginOtp.state,
        legalPage,
        oauthAuthorize:
          typeof window !== 'undefined' && isOAuthAuthorizePath(window.location.pathname),
        view: view ?? fallbackView,
        eventKind: eventSurface.kind,
        eventId:
          (view ?? fallbackView) === 'cockpit'
            ? cockpitEventId
            : eventSurface.kind === 'list'
              ? undefined
              : eventSurface.eventId,
        shiftKind: shiftSurface.kind,
        shiftId: shiftSurface.kind === 'list' ? undefined : shiftSurface.shiftId,
      }),
    [
      loading,
      fillBootDone,
      tokenFill,
      privacyGate.status,
      trackToken,
      session,
      passwordSetupReason,
      loginOtp.state,
      legalPage,
      view,
      fallbackView,
      eventSurface,
      shiftSurface,
      cockpitEventId,
    ],
  )

  // Not in the effect below: a page that crashes while it first opens never gets that far.
  if (analyticsPath) rememberCrashPage(analyticsPath)

  useEffect(() => {
    if (analyticsPath) {
      captureAppPageview(analyticsPath)
      startDatadogView(analyticsPath)
    }
  }, [analyticsPath])

  const loginOtpClearedFor = useRef<string | null>(null)
  const loginOtpKey = loginOtpGateKey({
    signedIn: Boolean(session?.user),
    passwordSetup: Boolean(passwordSetupReason),
    otpLoginEnabled: Boolean(profile?.otp_login_enabled),
    userId: session?.user?.id ?? user?.id ?? null,
  })
  useEffect(() => {
    const userId = session?.user?.id ?? null
    const decision = loginOtpCheck({
      signedIn: Boolean(session?.user),
      passwordSetup: Boolean(passwordSetupReason),
      impersonating: isImpersonating(),
      otpLoginEnabled: Boolean(profile?.otp_login_enabled),
      userId,
      clearedUserId: loginOtpClearedFor.current,
    })
    if (decision === 'keep') return
    if (decision === 'idle') {
      loginOtpClearedFor.current = null
      setLoginOtp({ state: 'idle' })
      return
    }
    if (decision === 'ok') {
      setLoginOtp({ state: 'ok' })
      return
    }

    let active = true
    setLoginOtp({ state: 'checking' })
    void resolveOtpGate('login_device', fetchOtpStatus, undefined, undefined, () => !active).then(
      (gate) => {
        if (!active) return
        if (gate.state === 'required') {
          setLoginOtp(gate)
          return
        }
        if (userId) loginOtpClearedFor.current = userId
        setLoginOtp({ state: 'ok' })
      },
    )

    return () => {
      active = false
    }
    // Keyed on who is signed in, not on the session object: a token refresh or a
    // tab coming back to the foreground must not restart the gate and text again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loginOtpKey])

  usePresenceHeartbeat(Boolean(session && !passwordSetupReason && loginOtp.state === 'ok'))
  const signedIn = Boolean(session && !passwordSetupReason && loginOtp.state === 'ok')
  const { currentShift, lastKnownShift, reloadCurrentShift } = useCurrentShift(signedIn)
  const clockNow = useMinuteClock()
  const shiftScreenOpenedRef = useRef(false)
  const bootedOnRoute = useRef(boot.view !== null).current
  const currentShiftPhase = currentShift ? shiftWindowPhase(currentShift, clockNow) : 'legacy'
  const lastKnownShiftEnded =
    lastKnownShift !== null && shiftWindowPhase(lastKnownShift, clockNow) === 'finishing'

  function openCurrentShiftScreen() {
    if (!currentShift) return
    setLegalPage(null)
    setEventSurface({ kind: 'list' })
    setShiftSurface({ kind: 'detail', shiftId: currentShift.id })
    setView(manages ? 'shifts' : 'my_shifts')
  }

  useEffect(() => {
    if (!signedIn) shiftScreenOpenedRef.current = false
  }, [signedIn])

  useEffect(() => {
    if (!signedIn || !currentShift) return
    const alreadyOpened = shiftScreenOpenedRef.current
    if (!shouldOpenShiftScreen({ phase: currentShiftPhase, alreadyOpened })) return
    shiftScreenOpenedRef.current = true
    if (bootedOnRoute) return
    openCurrentShiftScreen()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, currentShift, currentShiftPhase])

  // An ended shift leaves the bar once it is fully logged, and comes back when one of its
  // events is reopened. Both end with a change of screen, so each one asks the server again.
  useEffect(() => {
    if (signedIn && lastKnownShiftEnded) reloadCurrentShift()
  }, [signedIn, lastKnownShiftEnded, view, eventSurface, shiftSurface, reloadCurrentShift])

  const prelaunch = usePrelaunchGate(
    session && !passwordSetupReason ? (user?.id ?? null) : null,
    roles,
  )
  useCobrowse({
    signedIn: Boolean(session && !passwordSetupReason && loginOtp.state === 'ok'),
    impersonating: superAdminChrome.impersonating,
    identity: profile,
  })

  const entries = useMemo(() => {
    const list: NavEntry[] = []

    // Personal — top of nav for anyone who goes on calls.
    if (hasMineList) {
      list.push({
        view: 'mine',
        label: 'האירועים שלי',
        icon: NAV_ICONS.mine,
        attention: navAttention.mineEvents,
      })
      list.push({
        view: 'my_shifts',
        label: 'המשמרות שלי',
        icon: NAV_ICONS.my_shifts,
        attention: navAttention.myShifts,
      })
    }

    list.push({
      view: 'contacts',
      label: 'אנשי קשר',
      icon: NAV_ICONS.contacts,
    })
    list.push({
      view: 'map',
      label: 'מפה',
      icon: NAV_ICONS.map,
    })
    list.push({
      view: 'my_documents',
      label: 'המסמכים שלי',
      icon: NAV_ICONS.my_documents,
    })
    if (canManagePersonalFiles) {
      list.push({
        view: 'personal_files',
        label: 'תיקים אישיים',
        icon: NAV_ICONS.personal_files,
        alsoCurrentFor: ['personal_file'],
      })
    }

    // Shift-lead tools (admins also get these via manages).
    if (manages) {
      if (isDesktop) {
        list.push({
          view: 'cockpit',
          label: 'הקוקפיט',
          icon: NAV_ICONS.cockpit,
          section: SHIFT_LEAD_NAV_SECTION,
        })
      }
      list.push({
        view: 'events',
        label: 'אירועים',
        icon: NAV_ICONS.events,
        section: SHIFT_LEAD_NAV_SECTION,
      })
      list.push({
        view: 'shifts',
        label: 'משמרות',
        icon: NAV_ICONS.shifts,
        section: SHIFT_LEAD_NAV_SECTION,
      })
      if (reportsNavPlacement(roles) === 'shift_lead') {
        list.push({
          view: 'reports',
          label: isDesktop ? 'דוחות וסטטיסטיקות' : 'דוחות',
          icon: NAV_ICONS.reports,
          section: isDesktop ? SHIFT_LEAD_NAV_SECTION : undefined,
        })
      }
    }

    if (showSuperAdminNav) {
      list.push({
        menuId: 'super_admin',
        label: 'סופר־אדמין',
        icon: SUPER_ADMIN_NAV_ICON,
        section: isDesktop ? 'ניהול' : undefined,
        attention: navAttention.openFeedback,
        alsoCurrentFor: [
          'feedback',
          'event_locations',
          'event_audit',
          'ios_devices',
          'highway_junctions',
        ],
        children: [
          {
            view: 'feedback',
            label: 'משוב',
            icon: NAV_ICONS.feedback,
            attention: navAttention.openFeedback,
          },
          {
            view: 'event_locations',
            label: 'מיקומים',
            icon: NAV_ICONS.event_locations,
          },
          {
            view: 'highway_junctions',
            label: 'צמתים',
            icon: NAV_ICONS.highway_junctions,
          },
          {
            view: 'event_audit',
            label: 'יומן שינויים',
            icon: NAV_ICONS.event_audit,
          },
          {
            view: 'ios_devices',
            label: 'מכשירי iOS',
            icon: NAV_ICONS.ios_devices,
          },
        ],
      })
    }

    if (isAdmin) {
      if (isDesktop) {
        for (const segment of ADMIN_SEGMENTS) {
          const settings = segment.id === 'lists'
          list.push({
            view: segment.id,
            label: segment.label,
            icon: NAV_ICONS[segment.id],
            section: settings ? undefined : 'ניהול',
            pin: settings ? 'end' : undefined,
          })
        }
      } else {
        // Mobile: one ניהול tab; other admin views via the segment control.
        list.push({
          view: 'users',
          label: 'ניהול',
          icon: NAV_ICONS.users,
          alsoCurrentFor: ADMIN_MOBILE_HUB_VIEWS,
        })
      }
    }

    // Profile + Settings: desktop sidebar footer — mobile uses the app-bar / admin hub.
    // Super Admin opens profile from the avatar menu only (no sidebar pin).
    if (isDesktop && !isSuperAdmin) {
      list.push({
        view: 'profile',
        label: 'פרופיל',
        icon: NAV_ICONS.profile,
        pin: 'end',
      })
    }

    return list
  }, [
    manages,
    hasMineList,
    isAdmin,
    isSuperAdmin,
    canManagePersonalFiles,
    showSuperAdminNav,
    isDesktop,
    navAttention,
    roles,
  ])

  function isAllowedView(next: AppView): boolean {
    return isAllowedAppView(next, {
      manages,
      hasMineList,
      isAdmin,
      isSuperAdmin,
      canManagePersonalFiles,
    })
  }

  if (trackToken) {
    return (
      <div className="shell" data-theme="field">
        <main className="shell__main">
          <LiveTrackPage trackToken={trackToken} />
        </main>
      </div>
    )
  }

  if (privacyGate.status === 'checking') {
    return (
      <div className="shell" data-theme="field">
        <main className="shell__main">
          <EventListSkeleton count={3} />
        </main>
      </div>
    )
  }

  if (legalPage === 'privacy' && privacyGate.status === 'embedded') {
    return (
      <div className="shell" data-theme="field">
        <main className="shell__main">
          <PrivacyPolicyPage />
        </main>
      </div>
    )
  }

  if (legalPage === 'delete_data') {
    return (
      <StandaloneShell onRestored={goHome}>
        <DeleteDataPage onBack={closeLegalPage} />
      </StandaloneShell>
    )
  }

  if (legalPage === 'support') {
    return (
      <StandaloneShell onRestored={goHome}>
        <SupportPage onBack={closeLegalPage} />
      </StandaloneShell>
    )
  }

  if (loading || !fillBootDone || tokenFill.status === 'checking') {
    return (
      <div className="shell" data-theme="field">
        <main className="shell__main">
          <EventListSkeleton count={3} />
        </main>
      </div>
    )
  }

  if (legalPage === 'android') {
    return (
      <StandaloneShell onRestored={goHome}>
        <AndroidDownloadPage onBack={closeLegalPage} />
      </StandaloneShell>
    )
  }

  if (legalPage === 'ios') {
    const justEnrolled =
      typeof window !== 'undefined' &&
      window.location.pathname.replace(/\/+$/, '') === '/ios/enrolled'
    return (
      <StandaloneShell onRestored={goHome}>
        <IosDownloadPage
          onBack={closeLegalPage}
          signedIn={Boolean(session)}
          onRequestLogin={requestIosLogin}
          justEnrolled={justEnrolled}
        />
      </StandaloneShell>
    )
  }

  // Invite/recovery gate is driven by intent, not by an existing session.
  // verifyOtp may still be binding the session; never fall through to sign-in.
  if (passwordSetupReason) {
    return (
      <LoginPage
        key={`setup-${passwordSetupReason}`}
        forceSetPassword
        onOpenAndroid={openAndroidDownload}
      />
    )
  }

  // Scoped fill link — no Auth session required while the token is valid.
  if (!session && tokenFill.status === 'ready') {
    return (
      <div className="shell" data-theme="field">
        <main className="shell__main">
          <ResponderFillPage
            eventId={tokenFill.eventId}
            fillToken={tokenFill.fillToken}
            onBack={() => {
              setTokenFill({ status: 'idle' })
              try {
                const url = new URL(window.location.href)
                url.searchParams.delete('fill_token')
                window.history.replaceState({}, '', url.pathname + url.search + url.hash)
              } catch {
                /* ignore */
              }
            }}
            onCompleted={() => {
              setTokenFill({ status: 'idle' })
              try {
                const url = new URL(window.location.href)
                url.searchParams.delete('fill_token')
                window.history.replaceState({}, '', url.pathname + url.search + url.hash)
              } catch {
                /* ignore */
              }
            }}
          />
        </main>
      </div>
    )
  }

  if (!session) {
    if (legalPage === 'privacy') {
      return (
        <div className="shell" data-theme="field">
          <main className="shell__main">
            <PrivacyPolicyPage onBack={() => setLegalPage(null)} />
          </main>
        </div>
      )
    }
    if (legalPage === 'delete_data') {
      return (
        <div className="shell" data-theme="field">
          <main className="shell__main">
            <DeleteDataPage onBack={() => setLegalPage(null)} />
          </main>
        </div>
      )
    }
    return (
      <>
        {tokenFill.status === 'blocked' ? (
          <div className="shell" data-theme="field">
            <main className="shell__main">
              <EmptyState
                icon={<ShieldAlert size={40} strokeWidth={1.75} aria-hidden="true" />}
                title="קישור הדיווח"
                caption={tokenFill.message}
                action={
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => setTokenFill({ status: 'idle' })}
                  >
                    להמשך להתחברות
                  </Button>
                }
              />
            </main>
          </div>
        ) : (
          <LoginPage
            key="signin"
            onOpenAndroid={openAndroidDownload}
          />
        )}
      </>
    )
  }

  if (loginOtp.state === 'checking' || loginOtp.state === 'idle') {
    return (
      <div className="shell" data-theme="field">
        <main className="shell__main">
          <EventListSkeleton count={3} />
        </main>
      </div>
    )
  }

  if (loginOtp.state === 'required') {
    return (
      <OtpGate
        purpose="login_device"
        maskedPhone={loginOtp.maskedPhone}
        autoSend={loginOtp.autoSend}
        onVerified={() => setLoginOtp({ state: 'ok' })}
      />
    )
  }

  // Before launch every route, deep links included, stops here for members
  // who are not admins or super admins.
  if (prelaunch === 'checking') {
    return (
      <div className="shell" data-theme="field">
        <main className="shell__main">
          <EventListSkeleton count={3} />
        </main>
      </div>
    )
  }

  if (prelaunch === 'blocked') {
    return <PrelaunchGatePage />
  }

  if (isOAuthAuthorizePath(window.location.pathname)) {
    const parsed = parseOAuthAuthorizeRequest({
      pathname: window.location.pathname,
      search: window.location.search,
    })
    if (!parsed.ok) {
      return <OAuthAuthorizePage request={null} error={parsed.error} />
    }
    return <OAuthAuthorizePage request={parsed.request} />
  }

  // Role allowlist — not nav entries — so profile / fuel / lists / reports stay
  // reachable when omitted from the mobile tab bar.
  const activeView: AppView =
    view && (isAllowedView(view) || personalFileCheckPending) ? view : fallbackView

  const isAdminHub = isAdmin && isAdminSegment(activeView)
  const onEvents = activeView === 'events' || activeView === 'mine'
  const onShifts = activeView === 'shifts' || activeView === 'my_shifts'
  const onReports = activeView === 'reports'
  const eventOverlay = eventSurface.kind !== 'list'
  const onEventHost = onEvents || onReports || (onShifts && eventOverlay)
  const scope: 'unit' | 'mine' = manages && activeView !== 'mine' ? 'unit' : 'mine'
  const shiftScope: 'unit' | 'mine' = manages && activeView !== 'my_shifts' ? 'unit' : 'mine'

  const onCockpit = activeView === 'cockpit'
  const immersiveSurface =
    onCockpit ||
    (onEventHost && (eventSurface.kind === 'form' || eventSurface.kind === 'fill')) ||
    (onShifts && eventOverlay) ||
    (onShifts && (shiftSurface.kind === 'form' || shiftSurface.kind === 'detail'))

  // Desktop always keeps the sidebar — no replacement top bar on forms/detail/fill.
  const shellWithSidebar = isDesktop
  const shellNarrow = isDesktop && immersiveSurface && !onCockpit
  // Manager desktop layout (tables / wide pages). Chrome is Command; content is Field.
  const commandShell = isDesktop && (manages || isAdminHub)

  function navigate(next: AppView) {
    if ((view ?? fallbackView) === 'users') clearOpenAdminUserForm()
    void discardAbandonedEmptyEventIfAny()
    const nextState = applyNavClick(
      { view: view ?? fallbackView, eventSurface, shiftSurface, sectionReset },
      next,
    )
    if (next !== 'lists' || view === 'lists') setListsPane(undefined)
    setLegalPage(null)
    setEventSurface(nextState.eventSurface)
    setShiftSurface(nextState.shiftSurface)
    setCockpitEventId(undefined)
    setPersonalFileSubjectId(undefined)
    setSearchQuery(undefined)
    setSearchReportFk(null)
    setContactsQuery(undefined)
    setEditUserId(undefined)
    setView(nextState.view)
    setSectionReset(nextState.sectionReset)
    setMissingKmOnly(false)
  }

  function openPersonalFile(subjectId: string) {
    clearOpenAdminUserForm()
    setLegalPage(null)
    setEventSurface({ kind: 'list' })
    setShiftSurface({ kind: 'list' })
    setPersonalFileSubjectId(subjectId)
    setPersonalFileOrigin(view === 'users' || view === 'personal_files' ? view : undefined)
    setView('personal_file')
  }

  function goHome() {
    setLegalPage(null)
    navigate(fallbackView)
  }

  function openSearch() {
    if (isDesktop) setSearchWindowOpen(true)
    else navigate('search')
  }

  function showSearchResults(query: string, prepared?: PreparedQuery) {
    if (prepared) handOffPrepared(prepared)
    navigate('search')
    setSearchQuery(query)
  }

  function openSearchEvent(eventId: string) {
    navigate(manages ? 'events' : 'mine')
    setEventSurface({ kind: 'detail', eventId })
  }

  function openSearchPerson(person: PersonHit) {
    if (isAdmin) {
      navigate('users')
      setEditUserId(person.id)
      return
    }
    // אנשי קשר leaves out the person who is looking.
    if (person.id === user?.id) {
      navigate('profile')
      return
    }
    navigate('contacts')
    setContactsQuery(person.full_name)
  }

  const canOpenView = (target: string) => isAllowedView(target as AppView)
  const searchRole = searchRoleFor(roles)
  const searchPages: SearchPageLink[] = entries
    .flatMap((entry) => [entry, ...(entry.children ?? [])])
    .flatMap((entry) => (entry.view ? [{ view: entry.view, label: entry.label }] : []))
  const searchProps = {
    role: searchRole,
    onOpenEvent: openSearchEvent,
    onOpenPerson: openSearchPerson,
    onNavigate: (target: string) => {
      if (canOpenView(target)) navigate(target as AppView)
    },
    pages: searchPages,
    shortcuts: searchShortcutsFor(searchRole).filter((link) => canOpenView(link.view)),
    canOpenReports: canOpenView('reports'),
  }

  function openNewEventForm() {
    if ((view ?? fallbackView) === 'users') clearOpenAdminUserForm()
    void discardAbandonedEmptyEventIfAny()
    setLegalPage(null)
    setView('events')
    setEventCreateNonce((n) => n + 1)
    // A new event is too recent for the short list, so it would look lost there.
    setMissingKmOnly(false)
    setEventSurface({ kind: 'form' })
    setShiftSurface({ kind: 'list' })
  }

  return (
    <AppShell
      withSidebar={shellWithSidebar}
      narrow={shellNarrow}
      // No footer on the phone / tablet shell; only the desktop sidebar layout shows it.
      showSecurityBadge={isDesktop && shouldShowSecurityBadge(immersiveSurface) && legalPage === null}
      onOpenPrivacy={() => setLegalPage('privacy')}
      onOpenAndroid={openAndroidDownload}
      view={activeView}
      onNavigate={navigate}
      onHome={goHome}
      onOpenSearch={openSearch}
      entries={entries}
      onCreateEvent={manages ? openNewEventForm : undefined}
      creatingEvent={isSidebarCreateEventCurrent(eventSurface)}
      feedbackPagePath={analyticsPath}
      topNotice={
        currentShift &&
        showBar({
          phase: currentShiftPhase,
          onShiftScreenOfThisShift:
            onShifts &&
            shiftSurface.kind === 'detail' &&
            shiftSurface.shiftId === currentShift.id,
        }) ? (
          <OnShiftBar
            shift={currentShift}
            phase={currentShiftPhase}
            now={clockNow}
            onOpenShift={openCurrentShiftScreen}
          />
        ) : null
      }
    >
      {legalPage === 'privacy' ? (
        <PrivacyPolicyPage onBack={closeLegalPage} />
      ) : legalPage === 'delete_data' ? (
        <DeleteDataPage onBack={closeLegalPage} />
      ) : onCockpit ? (
        <CockpitPage
          key={sectionReset}
          selectedEventId={cockpitEventId}
          onSelectEvent={setCockpitEventId}
        />
      ) : (
      <>
        {onReports ? (
          <div hidden={eventSurface.kind !== 'list'}>
            <div
              className={['stack-4', commandShell ? 'page--wide' : ''].filter(Boolean).join(' ')}
            >
              {isAdmin && !isDesktop ? (
                <AdminSegmentBar view="reports" onChange={navigate} />
              ) : null}
              <ReportsPage
                key={sectionReset}
                asTable={Boolean(commandShell)}
                onOpenEvent={(eventId) => setEventSurface({ kind: 'detail', eventId })}
              />
            </div>
          </div>
        ) : null}
        {onEventHost && eventSurface.kind === 'form' ? (
        <EventFormPage
          key={`event-form-${eventCreateNonce}`}
          eventId={eventSurface.eventId}
          focusResponderId={eventSurface.focusResponderId}
          onCancel={(result) =>
            setEventSurface(
              result?.discarded || !eventSurface.eventId
                ? { kind: 'list' }
                : { kind: 'detail', eventId: eventSurface.eventId },
            )
          }
          onEventId={(id) =>
            setEventSurface({
              kind: 'form',
              eventId: id,
              focusResponderId: eventSurface.focusResponderId,
            })
          }
          onSaved={(id) => setEventSurface({ kind: 'detail', eventId: id })}
        />
      ) : onEventHost && eventSurface.kind === 'fill' ? (
        <ResponderFillPage
          eventId={eventSurface.eventId}
          onBack={() =>
            setEventSurface(
              eventSurface.returnTo === 'detail'
                ? { kind: 'detail', eventId: eventSurface.eventId }
                : { kind: 'list' },
            )
          }
          onCompleted={() =>
            setEventSurface(
              eventSurface.returnTo === 'detail'
                ? { kind: 'detail', eventId: eventSurface.eventId }
                : { kind: 'list' },
            )
          }
        />
      ) : onEventHost && eventSurface.kind === 'detail' ? (
        <EventDetailPage
          eventId={eventSurface.eventId}
          onBack={() => setEventSurface({ kind: 'list' })}
          onEdit={
            manages
              ? () => setEventSurface({ kind: 'form', eventId: eventSurface.eventId })
              : undefined
          }
          onFillOwn={() =>
            setEventSurface({
              kind: 'fill',
              eventId: eventSurface.eventId,
              returnTo: 'detail',
            })
          }
          onEditLeadFields={
            manages
              ? (responderId) =>
                  setEventSurface({
                    kind: 'form',
                    eventId: eventSurface.eventId,
                    focusResponderId: responderId,
                  })
              : undefined
          }
        />
      ) : onReports ? null : onShifts && shiftSurface.kind === 'form' ? (
        <ShiftFormPage
          shiftId={shiftSurface.shiftId}
          onBack={() =>
            setShiftSurface(
              shiftSurface.shiftId
                ? { kind: 'detail', shiftId: shiftSurface.shiftId }
                : { kind: 'list' },
            )
          }
          onSaved={(id) => setShiftSurface({ kind: 'detail', shiftId: id })}
        />
      ) : onShifts && shiftSurface.kind === 'detail' ? (
        <ShiftDetailPage
          shiftId={shiftSurface.shiftId}
          canManage={manages}
          isAdmin={isAdmin}
          onBack={() => setShiftSurface({ kind: 'list' })}
          onEdit={() => setShiftSurface({ kind: 'form', shiftId: shiftSurface.shiftId })}
          onDeleted={() => setShiftSurface({ kind: 'list' })}
          onOpenEvent={(eventId) => setEventSurface({ kind: 'detail', eventId })}
        />
      ) : activeView === 'profile' ? (
        <ProfilePage
          onOpenAndroid={openAndroidDownload}
          onOpenBotSettings={
            isAdmin
              ? () => {
                  setListsPane(SETTINGS_BOT_KEY)
                  navigate('lists')
                }
              : undefined
          }
        />
      ) : activeView === 'my_documents' && user ? (
        <MyDocumentsPage
          key={sectionReset}
          userId={user.id}
          viewOnly={superAdminChrome.impersonating}
          pendingCount={pendingDocuments?.length ?? 0}
        />
      ) : activeView === 'map' ? (
        <div className="page--wide">
          <UsersMapPage key={sectionReset} />
        </div>
      ) : activeView === 'feedback' && isSuperAdmin ? (
        <FeedbackBoardPage key={sectionReset} viewerId={user?.id ?? null} />
      ) : activeView === 'event_locations' && isSuperAdmin ? (
        <EventLocationsPage
          key={sectionReset}
          onOpenEvent={(eventId) => {
            setView('events')
            setEventSurface({ kind: 'detail', eventId })
            setShiftSurface({ kind: 'list' })
          }}
        />
      ) : activeView === 'event_audit' && isSuperAdmin ? (
        <EventAuditPage key={sectionReset} />
      ) : activeView === 'ios_devices' && isSuperAdmin ? (
        <IosDevicesAdminPage key={sectionReset} />
      ) : activeView === 'personal_file' ? (
        personalFileCheckPending || !personalFileSubjectId ? (
          <Skeleton height={320} />
        ) : (
          <PersonalFilePage
            key={personalFileSubjectId}
            subjectId={personalFileSubjectId}
            isAdmin={isAdmin}
            origin={personalFileOrigin}
            onBack={navigate}
          />
        )
      ) : activeView === 'personal_files' ? (
        personalFileCheckPending ? (
          <Skeleton height={320} />
        ) : (
          <PersonalFilesListPage key={sectionReset} onOpenFile={openPersonalFile} />
        )
      ) : activeView === 'highway_junctions' && isSuperAdmin ? (
        <HighwayJunctionsPage key={sectionReset} />
      ) : isAdminHub && isAdminSegment(activeView) ? (
          <div
            className={['stack-4', activeView === 'users' ? 'page--wide page--users' : '']
              .filter(Boolean)
              .join(' ')}
          >
            {!isDesktop ? (
              <AdminSegmentBar view={activeView} onChange={navigate} />
            ) : null}
            {activeView === 'lists' ? (
              <AdminListsPage key={sectionReset} initialPane={listsPane} />
            ) : activeView === 'fuel_quarter' ? (
              <FuelQuarterPage key={sectionReset} />
            ) : activeView === 'documents' ? (
              <AdminDocumentsPage key={sectionReset} />
            ) : (
              <AdminUsersPage
                key={sectionReset}
                editUserId={editUserId}
                onOpenPersonalFile={canManagePersonalFiles ? openPersonalFile : undefined}
              />
            )}
          </div>
      ) : activeView === 'search' ? (
        <SearchPage
          key={sectionReset}
          {...searchProps}
          initialQuery={searchQuery ?? ''}
          onQueryChange={(q) => setSearchQuery(q || undefined)}
          initialReportFk={searchReportFk}
        />
      ) : activeView === 'contacts' ? (
        <div className={isDesktop ? 'page--wide' : undefined}>
          <ContactsPage key={`${sectionReset}:${contactsQuery ?? ''}`} initialQuery={contactsQuery} />
        </div>
      ) : onShifts ? (
        <ShiftsPage
          key={sectionReset}
          scope={shiftScope}
          asTable={Boolean(commandShell && shiftScope === 'unit')}
          canManage={manages && shiftScope === 'unit'}
          onOpen={(shiftId) => {
            setEventSurface({ kind: 'list' })
            setShiftSurface({ kind: 'detail', shiftId })
          }}
          onFill={(shiftId) => setShiftSurface({ kind: 'form', shiftId })}
          onCreate={
            manages && shiftScope === 'unit'
              ? () => setShiftSurface({ kind: 'form' })
              : undefined
          }
        />
      ) : onEvents ? (
        <EventsPage
          key={`${sectionReset}:${scope}`}
          scope={scope}
          asTable={Boolean(commandShell && scope === 'unit')}
          canCreate={manages && scope === 'unit'}
          missingKmOnly={missingKmOnly}
          onMissingKmOnlyChange={setMissingKmOnly}
          onOpen={(eventId) => setEventSurface({ kind: 'detail', eventId })}
          onCreate={openNewEventForm}
          onFill={
            hasMineList
              ? (eventId) => setEventSurface({ kind: 'fill', eventId, returnTo: 'list' })
              : undefined
          }
        />
      ) : null}
      </>
      )}
      {signingUserId ? (
        <MandatoryDocumentGate
          pending={pendingDocuments ?? null}
          userId={signingUserId}
          onDismiss={dismissPendingDocument}
        />
      ) : null}
      <AlertDialog
        open={missingKmPopup !== null}
        status="warning"
        title="לתשומת ליבך"
        onClose={() => {
          writeMissingKmPopupDismissed()
          setMissingKmPopup(null)
        }}
        footer={
          <>
            <Button
              variant="primary"
              onClick={() => {
                writeMissingKmPopupDismissed()
                setMissingKmPopup(null)
                navigate('events')
                setMissingKmOnly(true)
              }}
            >
              להזנת הק״מ
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                writeMissingKmPopupDismissed()
                setMissingKmPopup(null)
              }}
            >
              תזכירו לי מאוחר יותר
            </Button>
          </>
        }
      >
        {missingKmPopup ? (
          <p className="t-body">{missingKmAlertMessage(missingKmPopup.count)}</p>
        ) : null}
      </AlertDialog>
      <PersonalVehiclePrompt
        userId={user?.id ?? null}
        enabled={documentsClear && missingKmPopup === null && !superAdminChrome.impersonating}
      />
      {searchWindowOpen && isDesktop && !documentsBlocking ? (
        <SearchWindow
          {...searchProps}
          onClose={() => setSearchWindowOpen(false)}
          onSubmit={showSearchResults}
          onOpenArchive={(fk, query) => {
            showSearchResults(query)
            setSearchReportFk(fk)
          }}
        />
      ) : null}
    </AppShell>
  )
}

function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <Gate />
      </ToastProvider>
    </AuthProvider>
  )
}

export default App
