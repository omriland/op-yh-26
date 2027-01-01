import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const getSession = vi.fn()
vi.mock('./supabase', () => ({ supabase: { auth: { getSession } } }))
vi.mock('./impersonationStash', () => ({ isImpersonating: () => false }))

let rememberCrashPage: typeof import('./crashReport').rememberCrashPage
let reportCrash: typeof import('./crashReport').reportCrash
const fetchMock = vi.fn()

function openPage(hostname: string) {
  vi.stubGlobal('window', { location: { hostname, pathname: '/' } })
}

function sentReport() {
  const [url, options] = fetchMock.mock.calls[0]
  return { url, options, body: JSON.parse(options.body) }
}

beforeEach(async () => {
  // Each test is a fresh page load.
  vi.resetModules()
  ;({ rememberCrashPage, reportCrash } = await import('./crashReport'))
  vi.stubEnv('VITE_SUPABASE_URL', 'https://db.example')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key')
  vi.stubGlobal('fetch', fetchMock.mockReset().mockResolvedValue(new Response()))
  getSession.mockReset().mockResolvedValue({ data: { session: { access_token: 'user-token' } } })
  openPage('yahpz.com')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('reportCrash', () => {
  it('sends the error and the open page, signed as the user', async () => {
    rememberCrashPage('/shifts')
    await reportCrash(new RangeError('bad date'))
    const { url, options, body } = sentReport()
    expect(url).toBe('https://db.example/functions/v1/crash-report')
    expect(options.headers.Authorization).toBe('Bearer user-token')
    expect(options.keepalive).toBe(true)
    expect(body).toMatchObject({ errorName: 'RangeError', message: 'bad date', page: '/shifts', viewingAs: false })
  })

  it('sends one report when one crash raises several errors', async () => {
    await reportCrash(new Error('first'))
    await reportCrash(new Error('second'))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(sentReport().body.message).toBe('first')
  })

  it('reports things thrown that are not errors', async () => {
    await reportCrash('plain text')
    expect(sentReport().body).toMatchObject({ errorName: 'Error', message: 'plain text', stack: '' })
  })

  it('sends nothing outside the live site', async () => {
    openPage('localhost')
    await reportCrash(new Error('x'))
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sends without the user when the sign-in does not answer', async () => {
    vi.useFakeTimers()
    getSession.mockReturnValue(new Promise(() => {}))
    const report = reportCrash(new Error('x'))
    await vi.advanceTimersByTimeAsync(1_000)
    await report
    expect(sentReport().options.headers.Authorization).toBe('Bearer anon-key')
  })

  it('never throws when the network is down', async () => {
    fetchMock.mockRejectedValue(new Error('offline'))
    await expect(reportCrash(new Error('x'))).resolves.toBeUndefined()
  })
})
