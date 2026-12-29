import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FrameData, PageData } from './pageData'
import { openReportPage, reportDocument } from './reportFrame'
import type { PrintNotes } from './reportFrame'

const HOSTILE = '</script><script>parent.hacked=1</script><!--<script>'
const data: PageData = { q: { kind: 'list', source: 'events', label: HOSTILE, names: ['א'], total: 1, rows: [{ values: ['\u2028שורה\u2029'] }] } }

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
  it('always scrolls, also when Claude closes the page to it', () => {
    // Tests get an empty text for a style sheet, so it is read from the disk.
    const style = readFileSync(resolve(import.meta.dirname, 'pageStyle.css'), 'utf8')
    expect(style.replace(/\s/g, '')).toContain('html,body{overflow:visible!important;}')
  })
  it('is Hebrew from right to left, with the page in its body', () => {
    expect(html).toContain('<html lang="he" dir="rtl">')
    expect(html).toContain('<body><h1>דוח</h1></body>')
  })
})

describe('reportDocument for print', () => {
  const PAGE = '<h1>דוח</h1>'
  const notes: PrintNotes = { title: 'אירועים & משמרות', lines: ['הופק ב-28.12.2026', 'שלוחה: צפון'] }
  const hostileNotes: PrintNotes = {
    title: `</title>${HOSTILE}`,
    lines: ['</footer></body></html><script>parent.hacked=1</script>', '<img src=x onerror="parent.hacked=1">'],
  }
  const plain = reportDocument(PAGE, {}, [], 7, '')
  const printed = (written = notes, shown: FrameData = {}) => reportDocument(PAGE, shown, [], 7, '', written)
  const policyOf = (html: string) => html.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)![1]
  const tagsOf = (html: string) => html.match(/<[/!]?[a-z-][^>]*>/gi)
  const ENTITIES: Record<string, string> = { lt: '<', gt: '>', quot: '"', '#39': "'", '#x27': "'", amp: '&' }
  const asRead = (html: string) => html.replace(/&(lt|gt|quot|#39|#x27|amp);/g, (_, name: string) => ENTITIES[name])
  const titleOf = (html: string) => asRead(html.match(/<title>([^<]*)<\/title>/)![1])
  const afterPage = (html: string) => html.slice(html.lastIndexOf(PAGE) + PAGE.length)

  it('has the title, and after the page the lines in their order', () => {
    const html = printed()
    expect(titleOf(html)).toBe('אירועים & משמרות')
    const [first, second] = notes.lines.map((line) => afterPage(html).indexOf(line))
    expect(first).toBeGreaterThanOrEqual(0)
    expect(second).toBeGreaterThan(first)
  })
  it('shows hostile text as text: it opens and closes no tag', () => {
    const html = printed(hostileNotes)
    expect(tagsOf(html)).toEqual(tagsOf(printed()))
    expect(titleOf(html)).toBe(hostileNotes.title)
    for (const line of hostileNotes.lines) expect(asRead(afterPage(html))).toContain(line)
  })
  it.each([['on screen', undefined], ['in print', notes]])('keeps the label of a missing query from ending the script, %s', (_, written) => {
    const missing = (label: string): FrameData => ({ fuel: { kind: 'missing', label } })
    const html = reportDocument(PAGE, missing(HOSTILE), [], 7, '', written)
    expect(tagsOf(html)).toEqual(tagsOf(reportDocument(PAGE, missing('דלק'), [], 7, '', written)))
  })
  it('has the same network policy as on screen, and hides no part of the page either', () => {
    expect(policyOf(printed())).toBe(policyOf(plain))
    const hidden = reportDocument('<template shadowrootmode="open"></template>', {}, [], 7, '', notes)
    expect(hidden.split('<body')[1]).not.toContain('shadowrootmode')
  })
  it('is set for A4 paper, and the page on screen is not', () => {
    // A style sheet reads as empty in tests, so those in the folder are read from the disk.
    const styleOf = (name: string) => readFileSync(resolve(import.meta.dirname, name), 'utf8')
    const styles = readdirSync(import.meta.dirname).filter((name) => name.endsWith('.css')).map(styleOf).join('')
    expect((printed() + styles).match(/@page\s*\{[^}]*A4/)).not.toBeNull()
    expect((plain + styleOf('pageStyle.css')).includes('@page')).toBe(false)
  })
  it('has the script that prints, and the page on screen does not', () => {
    expect(printed()).toContain('printable')
    expect(plain).not.toContain('printable')
  })
  it('adds nothing to the page on screen', () => {
    const withoutCode = plain.replace(/(<style>)[\s\S]*?(<\/style>)/, '$1$2').replace(/(<script>)[\s\S]*?(<\/script>)/, '$1$2').replace(policyOf(plain), 'POLICY')
    expect(withoutCode).toBe(
      '<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="POLICY">' +
        `<meta name="viewport" content="width=device-width,initial-scale=1"><style></style><script></script></head><body>${PAGE}</body></html>`,
    )
  })
})

describe('openReportPage', () => {
  async function open() {
    let hear: (event: unknown) => void = () => {}
    const contentWindow = { postMessage: vi.fn() }
    const attributes: Record<string, string> = {}
    const classes = new Set<string>()
    const frame = {
      contentWindow,
      inert: false,
      hidden: false,
      style: {} as Record<string, string>,
      tabIndex: 0,
      ariaHidden: null as string | null,
      srcdoc: '',
      setAttribute: (name: string, value: string) => (attributes[name] = value),
      classList: classes,
      remove: vi.fn(),
    }
    vi.stubGlobal('fetch', async () => ({ ok: false }))
    vi.stubGlobal('document', { createElement: () => frame })
    const removeEventListener = vi.fn()
    vi.stubGlobal('window', { setTimeout, addEventListener: (_: string, listener: typeof hear) => (hear = listener), removeEventListener })
    const onShow = vi.fn()
    const onOpen = vi.fn()
    const parts = { answer: vi.fn(async () => ({ problem: 'אין' })), behind: () => null }
    const opening = openReportPage({ box: { append: () => {} } as unknown as HTMLElement, page: '<p></p>', data: {}, knownNumbers: [], onShow, onOpen, parts })
    await vi.waitFor(() => expect(frame.srcdoc).not.toBe(''))
    const run = (startArguments(frame.srcdoc) as unknown[])[2] as number
    const say = (message: object, source: unknown = contentWindow) => hear({ source, data: { run, ...message } })
    return { frame, classes, attributes, opening, onShow, onOpen, parts, posted: contentWindow.postMessage, say, run, removeEventListener, listener: () => hear }
  }

  it('seals the frame: scripts only, and no origin of the app', async () => {
    const { attributes, opening, say } = await open()
    expect(attributes.sandbox).toBe('allow-scripts')
    say({ ready: true })
    await opening
  })
  it('keeps the page out of reach until it is shown', async () => {
    const { frame, classes, opening, say } = await open()
    expect([frame.tabIndex, frame.ariaHidden, classes.has('report-page--shown')]).toEqual([-1, 'true', false])
    say({ ready: true })
    const page = await opening
    page.show()
    expect([frame.tabIndex, frame.ariaHidden, classes.has('report-page--shown')]).toEqual([0, null, true])
    page.setReachable(false)
    expect([frame.tabIndex, frame.ariaHidden, classes.has('report-page--shown')]).toEqual([-1, 'true', true])
  })
  it('never closes the frame to the mouse while it is drawn, or Safari leaves it without scrolling', async () => {
    const { frame, attributes, opening, say } = await open()
    const { inert, hidden, style } = frame
    expect({ inert, hidden, style }).toEqual({ inert: false, hidden: false, style: {} })
    expect(Object.keys(attributes)).toEqual(['sandbox'])
    say({ ready: true })
    await opening
  })
  it('hears only its own frame and run, and reports each error once', async () => {
    const { opening, onShow, say, run } = await open()
    say({ error: 'זר' }, {})
    say({ error: 'ישן', run: run - 1 })
    say({ error: 'x is not defined' })
    say({ error: 'x is not defined' })
    say({ show: 'sum.events' })
    say({ ready: true, strangeNumbers: [77] })
    const page = await opening
    expect(page).toMatchObject({ errors: ['x is not defined'], strangeNumbers: ['77'] })
    expect(onShow).not.toHaveBeenCalled()
    page.show()
    say({ show: 'sum.events' })
    expect(onShow).toHaveBeenCalledWith('sum.events')
  })
  it('answers its own page under the number of the ask, and nobody else', async () => {
    const { opening, parts, posted, say, run } = await open()
    say({ ask: { id: 4, kind: 'map' } }, {})
    say({ ask: { id: 4, kind: 'map' }, run: run + 1 })
    expect(parts.answer).not.toHaveBeenCalled()
    say({ ask: { id: 4, kind: 'map' } })
    await vi.waitFor(() => expect(posted).toHaveBeenCalledWith({ run, answer: { id: 4, problem: 'אין' } }, '*'))
    expect(parts.answer).toHaveBeenCalledWith({ id: 4, kind: 'map' }, undefined)
    say({ ready: true })
    await opening
  })
  it('opens what was clicked on a map only after the page is shown', async () => {
    const { opening, onOpen, say } = await open()
    say({ open: { query: 'q', places: [1] } })
    say({ ready: true })
    const page = await opening
    expect(onOpen).not.toHaveBeenCalled()
    page.show()
    say({ open: { query: 'q', places: [1] } })
    expect(onOpen).toHaveBeenCalledWith({ query: 'q', places: [1] })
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
