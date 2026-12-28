import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PageData } from './pageData'
import { openReportPage, reportDocument } from './reportFrame'

const HOSTILE = '</script><script>parent.hacked=1</script><!--<script>'
const data: PageData = { q: { kind: 'list', label: HOSTILE, names: ['א'], total: 1, rows: [{ values: ['\u2028שורה\u2029'] }] } }

/** What the page's start script hands to the runtime. */
function startArguments(html: string): unknown[] {
  const call = html.slice(html.lastIndexOf('\nstartReportPage('), html.indexOf('</script>'))
  let received: unknown[] = []
  new Function('startReportPage', call)((...values: unknown[]) => (received = values))
  return received
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('reportDocument', () => {
  const html = reportDocument('<h1>דוח</h1>', data, [HOSTILE], 7)

  it('allows no network: everything is closed but inline code and embedded pictures and fonts', () => {
    const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)![1]
    expect(policy.split(';')).toEqual(["default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline'", 'img-src data:', 'font-src data:', "form-action 'none'", "base-uri 'none'"])
    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<script>'))
  })
  it('leaves no part of the page hidden from its own document', () => {
    const page = '<div><template ShadowRootMode="open"><iframe srcdoc="x"></iframe></template></div>'
    const body = reportDocument(page, data, [], 7).split('<body>')[1]
    expect(body.toLowerCase()).not.toContain('shadowrootmode')
  })
  it('keeps markup inside the data from ending the script', () => {
    expect(html.match(/<\/script/gi)).toHaveLength(1)
    expect(html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>'))).not.toContain('<script>parent')
  })
  it('still hands the runtime the same texts, numbers and run', () => {
    const [received, known, run] = startArguments(html) as [PageData, string[], number]
    expect(received.q.label).toBe(HOSTILE)
    expect(known).toEqual([HOSTILE])
    expect(run).toBe(7)
  })
  it('is Hebrew from right to left, with the page in its body', () => {
    expect(html).toContain('<html lang="he" dir="rtl">')
    expect(html).toContain('<body><h1>דוח</h1></body>')
  })
})

describe('openReportPage', () => {
  async function open() {
    let hear: (event: unknown) => void = () => {}
    const contentWindow = {}
    const attributes: Record<string, string> = {}
    const frame = { contentWindow, inert: false, srcdoc: '', setAttribute: (name: string, value: string) => (attributes[name] = value), remove: vi.fn() }
    vi.stubGlobal('fetch', async () => ({ ok: false }))
    vi.stubGlobal('document', { createElement: () => frame })
    const removeEventListener = vi.fn()
    vi.stubGlobal('window', { setTimeout, addEventListener: (_: string, listener: typeof hear) => (hear = listener), removeEventListener })
    const onShow = vi.fn()
    const opening = openReportPage({ box: { append: () => {} } as unknown as HTMLElement, page: '<p></p>', data: {}, knownNumbers: [], onShow })
    await vi.waitFor(() => expect(frame.srcdoc).not.toBe(''))
    const run = (startArguments(frame.srcdoc) as unknown[])[2] as number
    const say = (message: object, source: unknown = contentWindow) => hear({ source, data: { run, ...message } })
    return { frame, attributes, opening, onShow, say, run, removeEventListener, listener: () => hear }
  }

  it('seals the frame: scripts only, no origin of the app, and nothing clickable until shown', async () => {
    const { frame, attributes, opening, say } = await open()
    expect(attributes.sandbox).toBe('allow-scripts')
    expect(frame.inert).toBe(true)
    say({ ready: true })
    await opening
  })
  it('hears only its own frame and run, and reports each error once', async () => {
    const { frame, opening, onShow, say, run } = await open()
    say({ error: 'זר' }, {})
    say({ error: 'ישן', run: run - 1 })
    say({ error: 'x is not defined' })
    say({ error: 'x is not defined' })
    say({ show: 'sum.events' })
    say({ ready: true, strangeNumbers: [77] })
    await expect(opening).resolves.toMatchObject({ errors: ['x is not defined'], strangeNumbers: ['77'] })
    expect(onShow).not.toHaveBeenCalled()
    frame.inert = false
    say({ show: 'sum.events' })
    expect(onShow).toHaveBeenCalledWith('sum.events')
  })
  it('gives up after 8 seconds on a page that never says it is ready', async () => {
    vi.useFakeTimers()
    const { opening } = await open()
    const done = vi.fn()
    void opening.then(done)
    await vi.advanceTimersByTimeAsync(7900)
    expect(done).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(100)
    expect(done).toHaveBeenCalledWith(expect.objectContaining({ errors: ['הדף לא סיים להיטען'], strangeNumbers: [] }))
  })
  it('takes the frame away and stops listening when closed', async () => {
    const { frame, opening, say, removeEventListener, listener } = await open()
    say({ ready: true })
    const page = await opening
    expect(frame.remove).not.toHaveBeenCalled()
    page.close()
    expect(frame.remove).toHaveBeenCalledTimes(1)
    expect(removeEventListener).toHaveBeenCalledWith('message', listener())
  })
})
