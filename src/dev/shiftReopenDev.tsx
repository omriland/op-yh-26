// DEV-ONLY harness: renders the REAL ShiftDetailPage with a mocked auth context. The page's
// database calls are not mocked here: a browser test answers them (see the check in the pull
// request that added the reopen). Served at /shift-reopen-dev.html. Not in the app bundle.
//
// ?role=super_admin (default) · admin · shift_lead · responder
// ?shift=<id> (default dev-shift)

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { AuthContext, type AuthState } from '../lib/auth'
import { canManageShifts } from '../lib/shiftEditAccess'
import { ToastProvider } from '../components/ui/Toast'
import { ShiftDetailPage } from '../pages/ShiftDetailPage'
import '../index.css'

const params = new URLSearchParams(window.location.search)
const ROLE_SETS: Record<string, string[]> = {
  super_admin: ['super_admin'],
  admin: ['admin'],
  shift_lead: ['shift_lead', 'responder'],
  responder: ['responder'],
}
const roleKey = params.get('role') && ROLE_SETS[params.get('role')!] ? params.get('role')! : 'super_admin'
const roles = ROLE_SETS[roleKey] as AuthState['roles']

const mockAuth = {
  session: null,
  user: { id: roleKey === 'responder' ? 'dev-crew' : 'dev-viewer' },
  profile: { id: 'dev-viewer', full_name: 'צופה לדוגמה', callsign: '100', active: true },
  roles,
  loading: false,
  passwordSetupReason: null,
  authBootstrapError: null,
  reloadProfile: async () => {},
  signIn: async () => ({ error: null }),
  requestPasswordReset: async () => ({ error: null }),
  updatePassword: async () => ({ error: null }),
  redeemInviteToken: async () => ({ error: null }),
  acknowledgePasswordSetup: () => {},
  signOut: async () => {},
} as unknown as AuthState

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthContext.Provider value={mockAuth}>
      <ToastProvider>
        <div className="shell" data-theme="field">
          <main className="shell__main">
            <ShiftDetailPage
              shiftId={params.get('shift') ?? 'dev-shift'}
              canManage={canManageShifts(roles)}
              isAdmin={roles.includes('admin') || roles.includes('super_admin')}
              onBack={() => console.info('[dev] back')}
              onEdit={() => console.info('[dev] edit')}
              onDeleted={() => console.info('[dev] deleted')}
              onOpenEvent={(id) => console.info('[dev] open event', id)}
            />
          </main>
        </div>
      </ToastProvider>
    </AuthContext.Provider>
  </StrictMode>,
)
