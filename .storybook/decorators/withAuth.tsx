import type { Decorator } from '@storybook/react-vite'
import { AuthContext, type AppRole, type AuthState, type Profile } from '../../src/lib/auth'

export type StoryAuthParameter = { role: AppRole }

const NAMES_BY_ROLE: Record<AppRole, string> = {
  responder: 'נועה כהן',
  shift_lead: 'דנה לוי',
  admin: 'יוסי מזרחי',
  super_admin: 'מיכל אברהם',
}

function createFakeProfile(role: AppRole): Profile {
  return {
    id: `story-${role}`,
    full_name: NAMES_BY_ROLE[role],
    email: `${role}@example.test`,
    callsign: 'אלפא 1',
    phone: '050-0000000',
    active: true,
    must_change_password: false,
    otp_login_enabled: false,
    otp_users_page_enabled: false,
    availability: 'available',
    available_from: null,
    lifetime_event_count: 12,
    lifetime_km: 340,
    lifetime_stats_updated_at: null,
  }
}

async function resolveWithoutError() {
  return { error: null }
}

export function createFakeAuthState(role: AppRole): AuthState {
  const profile = createFakeProfile(role)
  return {
    session: null,
    user: { id: profile.id, email: profile.email } as AuthState['user'],
    profile,
    roles: [role],
    loading: false,
    passwordSetupReason: null,
    authBootstrapError: null,
    reloadProfile: async () => undefined,
    signIn: resolveWithoutError,
    requestPasswordReset: resolveWithoutError,
    updatePassword: resolveWithoutError,
    redeemInviteToken: resolveWithoutError,
    acknowledgePasswordSetup: () => undefined,
    inviteLinkSignedInAs: null,
    continueInviteAsNewUser: async () => undefined,
    leaveInviteLink: () => undefined,
    signOut: async () => undefined,
  }
}

// Pick the fake role per story: parameters: { auth: { role: 'shift_lead' } }.
export const withAuth: Decorator = (Story, context) => {
  const auth = context.parameters.auth as StoryAuthParameter | undefined
  if (!auth) return <Story />
  return (
    <AuthContext.Provider value={createFakeAuthState(auth.role)}>
      <Story />
    </AuthContext.Provider>
  )
}
