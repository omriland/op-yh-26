import { describe, expect, it, vi } from 'vitest'
import {
  buildCrashEmail,
  crashFingerprint,
  handleCrashReport,
  isLiveSiteOrigin,
  parseCrashReport,
  type CrashEmail,
  type CrashReport,
  type CrashReportDeps,
} from '../../supabase/functions/_shared/crashReport'

const SENT_AT = new Date('2027-01-01T06:19:00Z')
const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'

const DATE_CRASH = {
  errorName: 'RangeError',
  message: 'date value is not finite in DateTimeFormat formatToParts()',
  stack: 'RangeError: date value is not finite\n    at Xa (https://yahpz.com/assets/index-a1B2c3D4.js:10:20)',
  page: '/shifts',
  version: '1.4.0',
  browser: CHROME,
  viewingAs: false,
}

function parse(changes: Record<string, unknown> = {}): CrashReport {
  const report = parseCrashReport({ ...DATE_CRASH, ...changes })
  if (!report) throw new Error('expected a valid report')
  return report
}

/** Behaves like the database: the first crash of a kind gets the email, repeats do not. */
function fakeDeps(changes: Partial<CrashReportDeps> = {}) {
  const sent: CrashEmail[] = []
  const claimed = new Map<string, number>()
  const emailed = new Set<string>()
  const deps: CrashReportDeps = {
    claimEmail: async (fingerprint) => {
      const timesSeen = (claimed.get(fingerprint) ?? 0) + 1
      claimed.set(fingerprint, timesSeen)
      const shouldEmail = !emailed.has(fingerprint)
      emailed.add(fingerprint)
      return { shouldEmail, timesSeen }
    },
    releaseEmail: async (fingerprint) => {
      emailed.delete(fingerprint)
    },
    findReporter: async () => ({ signedIn: true, callsign: '570' }),
    sendEmail: async (email) => {
      sent.push(email)
      return true
    },
    now: () => SENT_AT,
    ...changes,
  }
  return { deps, sent }
}

describe('handleCrashReport', () => {
  it('emails the page, the error, the call sign and the Israeli time', async () => {
    const { deps, sent } = fakeDeps()
    expect(await handleCrashReport(DATE_CRASH, deps)).toBe('emailed')
    expect(sent).toHaveLength(1)
    expect(sent[0].subject).toContain('/shifts')
    expect(sent[0].htmlInner).toContain('RangeError: date value is not finite')
    expect(sent[0].htmlInner).toContain('570')
    expect(sent[0].htmlInner).toContain('8:19')
  })

  it('sends one email for a crash that repeats', async () => {
    const { deps, sent } = fakeDeps()
    await handleCrashReport(DATE_CRASH, deps)
    expect(await handleCrashReport(DATE_CRASH, deps)).toBe('already_known')
    expect(sent).toHaveLength(1)
  })

  it('tries again on the next crash when the email was not sent', async () => {
    const answers = [false, true]
    const { deps } = fakeDeps({ sendEmail: async () => answers.shift() ?? false })
    expect(await handleCrashReport(DATE_CRASH, deps)).toBe('email_failed')
    expect(await handleCrashReport(DATE_CRASH, deps)).toBe('emailed')
  })

  it('tries again on the next crash when sending throws', async () => {
    let calls = 0
    const { deps } = fakeDeps({
      sendEmail: async () => {
        calls += 1
        if (calls === 1) throw new Error('network')
        return true
      },
    })
    await expect(handleCrashReport(DATE_CRASH, deps)).rejects.toThrow('network')
    expect(await handleCrashReport(DATE_CRASH, deps)).toBe('emailed')
  })

  it('still emails when the call sign lookup fails', async () => {
    const { deps, sent } = fakeDeps({
      findReporter: async () => {
        throw new Error('database')
      },
    })
    expect(await handleCrashReport(DATE_CRASH, deps)).toBe('emailed')
    expect(sent[0].htmlInner).toContain('לא ידוע')
  })

  it('gives the turn back when the email service does not answer', async () => {
    vi.useFakeTimers()
    const released: string[] = []
    const { deps } = fakeDeps({
      sendEmail: () => new Promise(() => {}),
      releaseEmail: async (fingerprint) => void released.push(fingerprint),
    })
    const result = expect(handleCrashReport(DATE_CRASH, deps)).rejects.toThrow('timeout')
    await vi.advanceTimersByTimeAsync(10_000)
    await result
    vi.useRealTimers()
    expect(released).toHaveLength(1)
  })

  it.each([true, false])('tells the database whether the person is signed in: %s', async (signedIn) => {
    const claimEmail = vi.fn(async () => ({ shouldEmail: false, timesSeen: 1 }))
    const { deps } = fakeDeps({ claimEmail, findReporter: async () => ({ signedIn, callsign: null }) })
    await handleCrashReport(DATE_CRASH, deps)
    expect(claimEmail).toHaveBeenCalledWith(expect.any(String), expect.any(Object), signedIn)
  })

  it.each([null, 'text', [], {}, { message: 5 }])('refuses %j without an email', async (body) => {
    const { deps, sent } = fakeDeps()
    expect(await handleCrashReport(body, deps)).toBe('invalid')
    expect(sent).toHaveLength(0)
  })
})

describe('parseCrashReport', () => {
  it('hides emails, phones and Hebrew text in the error and the stack', () => {
    const secretText = 'bad value דנה כהן dana@example.com 052-1234567'
    const report = parse({ message: secretText, stack: secretText, page: '/people/דנה?phone=0521234567' })
    for (const text of [report.message, report.stack, report.page]) {
      expect(text).not.toMatch(/[\u0590-\u05FF]|dana@|1234567/)
    }
    expect(report.message).toContain('bad value')
  })

  it.each(['03-5551234', '050 123 45 67', '12-345-67', '123456782'])('hides the number %s', (number) => {
    expect(parse({ message: `bad value ${number} here` }).message).toBe('bad value [number] here')
  })

  it('hides the data that a JSON error quotes', () => {
    const message = `Unexpected token 'D', "Dana Cohen, Herzl 5" is not valid JSON`
    expect(parse({ message }).message).toBe(`Unexpected token 'D', "[text]" is not valid JSON`)
  })

  it('hides a phone that sits on the cut', () => {
    expect(parse({ message: `${'x '.repeat(146)}0521234567` }).message).not.toContain('052')
  })

  it('removes what the database refuses to save', () => {
    expect(parse({ message: `a\u0000b ${'😀'.repeat(300)}` }).message).toMatch(/^ab (😀)+$/u)
  })

  it('accepts an error without a message when it has a stack', () => {
    expect(parse({ errorName: 'Error', message: '' }).stack).toContain('RangeError')
  })

  it('keeps the page on one line, since it goes in the subject', () => {
    expect(parse({ page: '/events\nBcc: x' }).page).toBe('/events Bcc: x')
  })

  it('drops the query, where links keep private tokens', () => {
    expect(parse({ page: '/fill?token=abc' }).page).toBe('/fill')
  })

  it('keeps the browser readable', () => {
    expect(parse().browser).toBe(CHROME)
  })

  it('cuts long fields', () => {
    const report = parse({ message: 'long words '.repeat(900), stack: 'line\n'.repeat(900) })
    expect(report.message.length).toBeLessThanOrEqual(300)
    expect(report.stack.split('\n').length).toBeLessThanOrEqual(6)
  })
})

describe('crashFingerprint', () => {
  const eventId = (digit: string) => `/events/${digit.repeat(8)}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`

  it('is the same for other events, other numbers and a new release', () => {
    const first = parse({ page: eventId('1'), message: 'row 5 in https://yahpz.com/assets/Page-a1B2c3D4.js' })
    const second = parse({
      page: eventId('2'),
      message: 'row 17 in https://yahpz.com/assets/Page-Zz_9-xYq.js',
      version: '2.0.0',
      stack: 'other',
    })
    expect(crashFingerprint(second)).toBe(crashFingerprint(first))
  })

  it('tells React errors apart by their number', () => {
    const reactError = (code: number) =>
      crashFingerprint(parse({ message: `Minified React error #${code}; visit https://react.dev/errors/${code} for` }))
    expect(reactError(310)).not.toBe(reactError(185))
  })

  it('differs by page, by error kind and by message', () => {
    const fingerprints = [
      parse(),
      parse({ page: '/events' }),
      parse({ errorName: 'TypeError' }),
      parse({ message: 'x is undefined' }),
    ].map(crashFingerprint)
    expect(new Set(fingerprints).size).toBe(4)
  })
})

describe('buildCrashEmail', () => {
  it('shows HTML from the report as text', () => {
    const report = parse({ message: '<img src=x>', stack: '<script>1</script>', browser: '<b>' })
    const email = buildCrashEmail(report, { callsign: '<i>5</i>', timesSeen: 1, at: SENT_AT })
    expect(email.htmlInner).not.toMatch(/<img|<script|<b>|<i>/)
    expect(email.htmlInner).toContain('&lt;img src=x&gt;')
  })

  it('says when a manager was viewing as the user', () => {
    const email = buildCrashEmail(parse({ viewingAs: true }), { callsign: '570', timesSeen: 1, at: SENT_AT })
    expect(email.htmlInner).toContain('צפייה כמשתמש 570')
  })
})

describe('isLiveSiteOrigin', () => {
  it('accepts only yahpz.com', () => {
    expect(isLiveSiteOrigin('https://yahpz.com')).toBe(true)
    expect(isLiveSiteOrigin('https://www.yahpz.com')).toBe(true)
    expect(isLiveSiteOrigin('http://localhost:5175')).toBe(false)
    expect(isLiveSiteOrigin('https://yahpz.com.evil.example')).toBe(false)
    expect(isLiveSiteOrigin(null)).toBe(false)
  })
})
