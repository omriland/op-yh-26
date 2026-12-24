import { beforeEach, describe, expect, it, vi } from 'vitest'

const { auth, invoke, stash } = vi.hoisted(() => ({
  auth: { getSession: vi.fn(), setSession: vi.fn(), signOut: vi.fn() },
  invoke: vi.fn(),
  stash: { read: vi.fn(), clear: vi.fn(), write: vi.fn() },
}))

vi.mock('./supabase', () => ({ supabase: { auth, functions: { invoke } } }))
vi.mock('./impersonationStash', () => ({
  readImpersonationStash: stash.read,
  clearImpersonationStash: stash.clear,
  writeImpersonationStash: stash.write,
}))
vi.mock('./rolePreviewStash', () => ({ clearRolePreviewStash: vi.fn() }))

import { startImpersonation, stopImpersonation } from './impersonation'

beforeEach(() => {
  vi.resetAllMocks()
  stash.read.mockReturnValue({
    actorAccessToken: 'actor-access',
    actorRefreshToken: 'actor-refresh',
    actorUserId: 'actor',
    targetUserId: 'target',
  })
  auth.getSession.mockResolvedValue({ data: { session: { access_token: 'actor-access' } } })
  auth.signOut.mockResolvedValue({ error: null })
  invoke.mockResolvedValue({ data: { ok: true }, error: null })
})

describe('stopImpersonation', () => {
  it('returns to the own account and forgets the viewed user', async () => {
    auth.setSession.mockResolvedValue({ data: { session: { user: { id: 'actor' } } }, error: null })
    expect(await stopImpersonation()).toEqual({ error: null })
    expect(auth.setSession).toHaveBeenCalledWith({
      access_token: 'actor-access',
      refresh_token: 'actor-refresh',
    })
    expect(stash.clear).toHaveBeenCalledTimes(1)
    expect(auth.signOut).not.toHaveBeenCalled()
  })

  it.each([
    ['no connection', { status: 0 }],
    ['another tab refreshed the sign-in at the same moment', { status: 409 }],
    ['too many requests', { status: 429 }],
    ['server down', { status: 503 }],
    ['no reason given', null],
  ])('keeps the way back when the return fails for now: %s', async (_reason, error) => {
    auth.setSession.mockResolvedValue({ data: { session: null }, error })
    const result = await stopImpersonation()
    expect(result.error).toContain('נסו שוב')
    expect(stash.clear).not.toHaveBeenCalled()
    expect(auth.signOut).not.toHaveBeenCalled()
  })

  it('keeps the way back when a refresh in flight answers with the viewed user', async () => {
    auth.setSession.mockResolvedValue({ data: { session: { user: { id: 'target' } } }, error: null })
    const result = await stopImpersonation()
    expect(result.error).toContain('נסו שוב')
    expect(stash.clear).not.toHaveBeenCalled()
  })

  it('signs out of the viewed user when the own sign-in is no longer valid', async () => {
    auth.setSession.mockResolvedValue({ data: { session: null }, error: { status: 403 } })
    const result = await stopImpersonation()
    expect(result.error).toContain('התחברו מחדש')
    expect(stash.clear).toHaveBeenCalledTimes(1)
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })
})

describe('startImpersonation', () => {
  it('does not switch accounts when the way back could not be saved', async () => {
    stash.read.mockReturnValue(null)
    stash.write.mockReturnValue(false)
    auth.getSession.mockResolvedValue({
      data: { session: { access_token: 'a', refresh_token: 'r', user: { id: 'actor' } } },
    })
    invoke.mockResolvedValue({
      data: {
        ok: true,
        access_token: 'target-access',
        refresh_token: 'target-refresh',
        target: { id: 'target', full_name: 'תמר אלון', callsign: '902' },
      },
      error: null,
    })
    const result = await startImpersonation('target')
    expect(result.error).toContain('נסו שוב')
    expect(auth.setSession).not.toHaveBeenCalled()
  })
})
