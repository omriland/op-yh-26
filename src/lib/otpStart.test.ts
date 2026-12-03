import { describe, expect, it, vi } from 'vitest'
import {
  START_COOLDOWN_MS,
  runOtpStart,
  type OtpStartDeps,
  type StartProfile,
} from '../../supabase/functions/_shared/otpStart'

const USER = 'user-1'
const START = Date.parse('2026-12-03T08:00:00.000Z')

type Challenge = { code_hash: string; created_at: string; expires_at: string }

function harness(options: {
  profile?: StartProfile | null
  impersonating?: boolean
  sendResults?: Array<{ ok: true } | { ok: false; error: string }>
  startAt?: number
} = {}) {
  let now = options.startAt ?? START
  let challenge: Challenge | null = null
  let profile: StartProfile | null =
    options.profile === undefined
      ? { phone: '0501234567', otp_login_enabled: true, otp_users_page_enabled: false }
      : options.profile
  const sendResults = [...(options.sendResults ?? [])]
  const sent: string[] = []
  let codeCounter = 0
  const loadProfile = vi.fn(async () => profile)

  const deps: OtpStartDeps = {
    nowMs: () => now,
    cooldown: new Map(),
    isImpersonating: async () => options.impersonating ?? false,
    loadProfile,
    loadFreshChallenge: async (nowIso) =>
      challenge && challenge.expires_at > nowIso ? { created_at: challenge.created_at } : null,
    saveChallenge: async (row) => {
      challenge = {
        code_hash: row.code_hash,
        created_at: row.created_at,
        expires_at: row.expires_at,
      }
      return true
    },
    storedCodeHash: async () => challenge?.code_hash ?? null,
    deleteChallenge: async (codeHash) => {
      if (challenge?.code_hash === codeHash) challenge = null
    },
    newCode: () => String(100000 + codeCounter++),
    hashCode: async (code) => `hash:${code}`,
    sendSms: async (e164, message) => {
      sent.push(`${e164}|${message}`)
      return sendResults.shift() ?? { ok: true }
    },
  }

  return {
    deps,
    sent,
    loadProfile,
    advance: (ms: number) => {
      now += ms
    },
    setProfile: (next: StartProfile | null) => {
      profile = next
    },
    challenge: () => challenge,
  }
}

describe('runOtpStart: the first send', () => {
  it('texts the code once and says it was sent', async () => {
    const h = harness()
    const result = await runOtpStart(h.deps, USER, 'login_device')
    expect(result.status).toBe(200)
    expect(result.body).toEqual({ ok: true, maskedPhone: '050-***-4567' })
    expect(h.sent).toHaveLength(1)
    expect(h.sent[0]).toContain('+972501234567')
    expect(h.sent[0]).toContain('100000')
  })

  it('does not send a second text for a second press inside the cooldown', async () => {
    const h = harness()
    await runOtpStart(h.deps, USER, 'login_device')
    h.advance(5_000)
    const second = await runOtpStart(h.deps, USER, 'login_device')
    expect(second.body).toMatchObject({ ok: true, reused: true })
    expect(h.sent).toHaveLength(1)
  })

  it('sends a new code once the cooldown has passed', async () => {
    const h = harness()
    await runOtpStart(h.deps, USER, 'login_device')
    h.advance(START_COOLDOWN_MS + 1)
    const second = await runOtpStart(h.deps, USER, 'login_device')
    expect(second.body).toEqual({ ok: true, maskedPhone: '050-***-4567' })
    expect(h.sent).toHaveLength(2)
    expect(h.challenge()?.code_hash).toBe('hash:100001')
  })

  it('sends only one text when two starts arrive together', async () => {
    const h = harness()
    const [a, b] = await Promise.all([
      runOtpStart(h.deps, USER, 'login_device'),
      runOtpStart(h.deps, USER, 'login_device'),
    ])
    expect(h.sent).toHaveLength(1)
    expect([a.body.reused, b.body.reused].filter(Boolean)).toHaveLength(1)
  })

  it('does not send from an isolate that lost the stored-code race', async () => {
    const h = harness()
    h.deps.storedCodeHash = async () => 'hash:from-another-isolate'
    const result = await runOtpStart(h.deps, USER, 'login_device')
    expect(result.body).toMatchObject({ ok: true, reused: true })
    expect(h.sent).toHaveLength(0)
  })

  it('keeps login and users-page starts apart', async () => {
    const both: StartProfile = {
      phone: '0501234567',
      otp_login_enabled: true,
      otp_users_page_enabled: true,
    }
    const login = harness({ profile: both })
    const usersPage = harness({ profile: both })
    usersPage.deps.cooldown = login.deps.cooldown
    await runOtpStart(login.deps, USER, 'login_device')
    const other = await runOtpStart(usersPage.deps, USER, 'users_page')
    expect(other.body).toEqual({ ok: true, maskedPhone: '050-***-4567' })
    expect(usersPage.sent).toHaveLength(1)
  })
})

describe('runOtpStart: a send that failed', () => {
  it('reports the failure and leaves no stored code behind', async () => {
    const h = harness({ sendResults: [{ ok: false, error: 'שליחת הקוד נכשלה. נסו שוב בעוד רגע.' }] })
    const result = await runOtpStart(h.deps, USER, 'login_device')
    expect(result.status).toBe(502)
    expect(h.challenge()).toBeNull()
  })

  it('texts again on the very next press instead of answering "sent"', async () => {
    const h = harness({ sendResults: [{ ok: false, error: 'x' }] })
    await runOtpStart(h.deps, USER, 'login_device')
    h.advance(2_000)
    const retry = await runOtpStart(h.deps, USER, 'login_device')
    expect(retry.status).toBe(200)
    expect(retry.body.reused).toBeUndefined()
    expect(h.sent).toHaveLength(2)
  })

  it('does not start a cooldown when the code could not be stored', async () => {
    const h = harness()
    const save = h.deps.saveChallenge
    h.deps.saveChallenge = async () => false
    const failed = await runOtpStart(h.deps, USER, 'login_device')
    expect(failed.status).toBe(500)
    h.deps.saveChallenge = save
    h.advance(1_000)
    const retry = await runOtpStart(h.deps, USER, 'login_device')
    expect(retry.body.reused).toBeUndefined()
    expect(h.sent).toHaveLength(1)
  })
})

describe('runOtpStart: refusals do not hold the cooldown', () => {
  it('sends right after OTP is switched on following a refusal', async () => {
    const h = harness({
      profile: { phone: '0501234567', otp_login_enabled: false, otp_users_page_enabled: false },
    })
    const refused = await runOtpStart(h.deps, USER, 'login_device')
    expect(refused.status).toBe(400)
    h.setProfile({ phone: '0501234567', otp_login_enabled: true, otp_users_page_enabled: false })
    h.advance(1_000)
    const result = await runOtpStart(h.deps, USER, 'login_device')
    expect(result.body.reused).toBeUndefined()
    expect(h.sent).toHaveLength(1)
  })

  it('refuses a phone that is not an Israeli mobile, then sends once it is fixed', async () => {
    const h = harness({
      profile: { phone: '031234567', otp_login_enabled: true, otp_users_page_enabled: false },
    })
    expect((await runOtpStart(h.deps, USER, 'login_device')).status).toBe(400)
    h.setProfile({ phone: '0521234567', otp_login_enabled: true, otp_users_page_enabled: false })
    h.advance(1_000)
    await runOtpStart(h.deps, USER, 'login_device')
    expect(h.sent).toHaveLength(1)
    expect(h.sent[0]).toContain('+972521234567')
  })

  it('answers 404 for a missing profile and sends nothing', async () => {
    const h = harness({ profile: null })
    expect((await runOtpStart(h.deps, USER, 'login_device')).status).toBe(404)
    expect(h.sent).toHaveLength(0)
  })

  it('rejects an unknown purpose before touching anything', async () => {
    const h = harness()
    const result = await runOtpStart(h.deps, USER, 'anything' as never)
    expect(result.status).toBe(400)
    expect(h.loadProfile).not.toHaveBeenCalled()
  })
})

describe('runOtpStart: view-as sessions', () => {
  it('never texts the person being viewed', async () => {
    const h = harness({ impersonating: true })
    const result = await runOtpStart(h.deps, USER, 'login_device')
    expect(result.status).toBe(403)
    expect(h.sent).toHaveLength(0)
    expect(h.loadProfile).not.toHaveBeenCalled()
    expect(h.challenge()).toBeNull()
  })
})
