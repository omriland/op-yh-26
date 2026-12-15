import { describe, expect, it } from 'vitest'
import {
  datadogBrowserEnabled,
  datadogLogsOptions,
  datadogRumOptions,
  datadogUserAttributes,
} from './datadogConfig'
import {
  redactLogMessage,
  redactUrl,
  scrubTelemetryEvent,
} from '../../supabase/functions/_shared/datadogPrivacy'
import {
  buildDatadogLog,
  installDatadogLogs,
  logIntakeUrl,
} from '../../supabase/functions/_shared/datadogLog'

const env = {
  applicationId: 'app-id',
  clientToken: 'client-token',
  site: 'datadoghq.eu',
  mode: 'production',
}

describe('datadog browser config', () => {
  it('stays off until both public tokens are set', () => {
    expect(datadogBrowserEnabled({})).toBe(false)
    expect(datadogBrowserEnabled({ applicationId: 'app-id' })).toBe(false)
    expect(datadogBrowserEnabled({ clientToken: 'client-token' })).toBe(false)
    expect(datadogBrowserEnabled(env)).toBe(true)
  })

  it('records every session, every replay, and every console line', () => {
    const rum = datadogRumOptions(env)
    const logs = datadogLogsOptions(env)
    expect(rum.sessionSampleRate).toBe(100)
    expect(rum.sessionReplaySampleRate).toBe(100)
    expect(rum.trackResources).toBe(true)
    expect(rum.trackUserInteractions).toBe(true)
    expect(rum.trackLongTasks).toBe(true)
    expect(rum.trackViewsManually).toBe(true)
    expect(rum.defaultPrivacyLevel).toBe('mask')
    expect(rum.enablePrivacyForActionName).toBe(true)
    expect(rum.service).toBe('yahpaz-web')
    expect(rum.env).toBe('production')
    expect(rum.site).toBe('datadoghq.eu')
    expect(logs.forwardConsoleLogs).toBe('all')
    expect(logs.forwardErrorsToLogs).toBe(true)
    expect(logs.sessionSampleRate).toBe(100)
    expect(datadogRumOptions({ ...env, mode: 'development' }).env).toBe('development')
    expect(datadogRumOptions({ ...env, site: '  ' }).site).toBe('datadoghq.com')
  })

  it('sends the user id and roles, not their name or email', () => {
    const user = datadogUserAttributes({
      userId: 'user-1',
      roles: ['shift_lead', 'responder'],
      impersonation: null,
    })
    expect(user).toEqual({
      id: 'user-1',
      role: 'shift_lead,responder',
      impersonating: 'false',
    })
    expect(user).not.toHaveProperty('email')
    expect(user).not.toHaveProperty('name')
  })

  it('attributes an impersonation session to the admin, not the member', () => {
    expect(
      datadogUserAttributes({
        userId: 'member-1',
        roles: ['responder'],
        impersonation: { actorUserId: 'admin-1', targetUserId: 'member-1' },
      }),
    ).toEqual({
      id: 'admin-1',
      role: 'responder',
      impersonating: 'true',
      impersonated_user_id: 'member-1',
    })
  })
})

describe('datadog privacy', () => {
  it('drops tokens from the page address and keeps ordinary flags', () => {
    const url = redactUrl(
      'https://yahpz.com/?fill_token=abc&set_password=1&token_hash=secret&q=%D7%A2%D7%9E%D7%A8%D7%99#access_token=jwt&type=invite',
    )
    const parsed = new URL(url)
    expect(parsed.searchParams.get('set_password')).toBe('1')
    expect(parsed.searchParams.has('fill_token')).toBe(false)
    expect(parsed.searchParams.has('token_hash')).toBe(false)
    expect(parsed.searchParams.has('q')).toBe(false)
    expect(parsed.hash).not.toContain('access_token')
    expect(parsed.hash).toContain('type=invite')
  })

  it('drops database filters and map coordinates from request urls', () => {
    const supabase = new URL(
      redactUrl(
        'https://rtvizpsfvtjowbimugns.supabase.co/rest/v1/profiles?full_name=eq.Omri&select=email',
      ),
    )
    expect(supabase.pathname).toBe('/rest/v1/profiles')
    expect(supabase.search).toBe('')
    const map = new URL(
      redactUrl('https://maps.googleapis.com/maps/api/staticmap?center=32.1,34.8&key=maps-key'),
    )
    expect(map.pathname).toBe('/maps/api/staticmap')
    expect(map.search).toBe('')
  })

  it('hides email, phone, and long secrets inside a log line', () => {
    const message = redactLogMessage(
      'invite failed for omri@example.com phone 050-123-4567 token aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa event 3207',
    )
    expect(message).toContain('[email]')
    expect(message).toContain('[phone]')
    expect(message).toContain('[secret]')
    expect(message).toContain('3207')
    expect(message).not.toContain('omri@example.com')
    expect(message).not.toContain('050-123-4567')
  })

  it('scrubs a telemetry event in place', () => {
    const event = {
      view: { url: 'https://yahpz.com/?fill_token=secret', referrer: 'https://yahpz.com/?q=plate' },
      error: { message: 'mail omri@example.com', resource: { url: 'https://yahpz.com/?track_token=abc' } },
    }
    scrubTelemetryEvent(event)
    expect(event.view.url).not.toContain('secret')
    expect(event.view.referrer).not.toContain('q=')
    expect(event.error.message).toContain('[email]')
    expect(event.error.resource.url).not.toContain('track_token')
  })
})

describe('datadog edge logs', () => {
  it('builds an intake url for the chosen site', () => {
    expect(logIntakeUrl('datadoghq.eu')).toBe('https://http-intake.logs.datadoghq.eu/api/v2/logs')
    expect(logIntakeUrl('  ')).toBe('https://http-intake.logs.datadoghq.com/api/v2/logs')
  })

  it('keeps the error text and code, and drops the row', () => {
    const body = buildDatadogLog('phone-otp', 'error', [
      'phone-otp: send',
      { message: 'rejected', code: '42703', details: 'עמרי 0501234567' },
    ])
    expect(body).toMatchObject({
      message: 'phone-otp: send rejected 42703',
      status: 'error',
      service: 'phone-otp',
      ddsource: 'supabase-edge',
    })
    expect(body?.message).not.toContain('0501234567')
    expect(body?.message).not.toContain('עמרי')
  })

  it('forwards console output with the api key in a header', async () => {
    const lines: string[] = []
    const posted: Array<{ url: string; key: string; body: string }> = []
    const fake = {
      log: (...args: unknown[]) => lines.push(args.join(' ')),
      info: () => {},
      warn: () => {},
      error: (...args: unknown[]) => lines.push(args.join(' ')),
      debug: () => {},
    }
    installDatadogLogs('send-email', {
      consoleImpl: fake as unknown as Console,
      getEnv: (name) => (name === 'DD_API_KEY' ? 'test-key' : 'datadoghq.eu'),
      fetchImpl: (async (url: RequestInfo | URL, init?: RequestInit) => {
        const headers = init?.headers as Record<string, string>
        posted.push({ url: String(url), key: headers['DD-API-KEY'] ?? '', body: String(init?.body) })
        return new Response('ok')
      }) as typeof fetch,
    })
    fake.error('send-email: Resend error', 502, 'omri@example.com')
    expect(lines).toEqual(['send-email: Resend error 502 omri@example.com'])
    expect(posted).toHaveLength(1)
    expect(posted[0]?.url).toBe('https://http-intake.logs.datadoghq.eu/api/v2/logs')
    expect(posted[0]?.key).toBe('test-key')
    expect(posted[0]?.body).not.toContain('test-key')
    expect(posted[0]?.body).toContain('[email]')
    expect(posted[0]?.body).toContain('send-email')
  })

  it('leaves console alone when the api key is missing', () => {
    const lines: string[] = []
    let fetches = 0
    const fake = {
      log: () => {},
      info: () => {},
      warn: () => {},
      error: (...args: unknown[]) => lines.push(args.join(' ')),
      debug: () => {},
    }
    installDatadogLogs('plate-scan', {
      consoleImpl: fake as unknown as Console,
      getEnv: () => undefined,
      fetchImpl: (async () => {
        fetches += 1
        return new Response('ok')
      }) as typeof fetch,
    })
    fake.error('plate-scan: missing key')
    expect(lines).toEqual(['plate-scan: missing key'])
    expect(fetches).toBe(0)
  })

  it('does not loop when the send fails', () => {
    let errors = 0
    const fake = {
      log: () => {},
      info: () => {},
      warn: () => {},
      error: (..._args: unknown[]) => {
        errors += 1
      },
      debug: () => {},
    }
    installDatadogLogs('admin-users', {
      consoleImpl: fake as unknown as Console,
      getEnv: (name) => (name === 'DD_API_KEY' ? 'test-key' : undefined),
      fetchImpl: (async () => {
        throw new Error('network')
      }) as typeof fetch,
    })
    fake.error('admin-users: down')
    expect(errors).toBe(1)
  })
})

describe('datadog flush', () => {
  it('waits for lines still being sent', async () => {
    const { flushDatadogLogs } = await import('../../supabase/functions/_shared/datadogLog')
    let finished = false
    const fakeConsole = { log() {}, info() {}, warn() {}, error() {}, debug() {} } as unknown as Console
    const slowFetch = (() =>
      new Promise((resolve) => setTimeout(() => {
        finished = true
        resolve(new Response('', { status: 202 }))
      }, 30))) as unknown as typeof fetch
    installDatadogLogs('flush-test', {
      consoleImpl: fakeConsole,
      getEnv: (name) => (name === 'DD_API_KEY' ? 'key' : undefined),
      fetchImpl: slowFetch,
    })
    fakeConsole.log('hello')
    expect(finished).toBe(false)
    await flushDatadogLogs()
    expect(finished).toBe(true)
  })
})
