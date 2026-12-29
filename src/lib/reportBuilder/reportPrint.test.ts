import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReportError } from './reportError'
import { printReport } from './reportPrint'

type Listener = (event: unknown) => void

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** Starts a print and waits until its frame is on the page. */
async function print() {
  const listenersByEvent = new Map<string, Set<Listener>>()
  const heardBy = (name: string) => listenersByEvent.get(name) ?? new Set<Listener>()
  const contentWindow = { postMessage: vi.fn() }
  const attributes: Record<string, string> = {}
  const frame = {
    contentWindow,
    style: { setProperty: () => {} } as Record<string, unknown>,
    className: '',
    classList: new Set<string>(),
    srcdoc: '',
    setAttribute: (name: string, value: string) => (attributes[name] = value),
    addEventListener: () => {},
    remove: vi.fn(),
  }
  // The browser reads the sandbox when the frame is added. A later change does not count.
  let sandboxWhenAdded: string | undefined
  let classesWhenAdded: string[] = []
  const append = vi.fn(() => {
    sandboxWhenAdded = attributes.sandbox
    classesWhenAdded = [...frame.className.split(' '), ...frame.classList, ...(attributes.class ?? '').split(' ')]
  })
  vi.stubGlobal('fetch', async () => ({ ok: false }))
  const page = { title: 'יהפ״ץ', createElement: () => frame, body: { append, appendChild: append } }
  vi.stubGlobal('document', page)
  vi.stubGlobal('window', {
    setTimeout,
    clearTimeout,
    addEventListener: (name: string, listener: Listener) => listenersByEvent.set(name, heardBy(name).add(listener)),
    removeEventListener: (name: string, listener: Listener) => heardBy(name).delete(listener),
  })
  const parts = { answer: vi.fn(async () => ({ problem: 'אין' })), behind: () => null }
  const printing = printReport({
    parts,
    page: '<h1>דוח</h1>',
    data: { fuel: { kind: 'missing', label: 'צריכת דלק' } },
    notes: { title: 'אירועי דצמבר', lines: ['הופק ב-28.12.2026'] },
  })
  const outcome = vi.fn()
  printing.then(outcome, outcome)
  await vi.advanceTimersByTimeAsync(0)
  expect(append).toHaveBeenCalledTimes(1)
  const run = Number(frame.srcdoc.match(/\nstartReportPage\(.*, (\d+)\)/)![1])
  const say = async (message: object, source: unknown = contentWindow) => {
    heardBy('message').forEach((listener) => listener({ source, data: { run, ...message } }))
    await vi.advanceTimersByTimeAsync(0)
  }
  /** The manager touches the app or presses a key. */
  const touch = (name: string) => [...heardBy(name)].forEach((listener) => listener({ type: name }))
  const listenerCount = () => [...listenersByEvent.values()].reduce((count, { size }) => count + size, 0)
  return { frame, page, touch, listenerCount, posted: contentWindow.postMessage, printing, outcome, run, say, sandboxWhenAdded, classesWhenAdded }
}

describe('printReport', () => {
  it('seals the frame: scripts and the print window only, never the origin of the app', async () => {
    expect((await print()).sandboxWhenAdded?.split(' ').sort()).toEqual(['allow-modals', 'allow-scripts'])
  })
  it('keeps the page, with its names and numbers, out of the recordings of the screen', async () => {
    expect((await print()).classesWhenAdded).toContain('ph-no-capture')
  })
  it('puts the page, its data and its notes in the frame', async () => {
    const { frame } = await print()
    for (const text of ['<h1>דוח</h1>', 'צריכת דלק', '<title>אירועי דצמבר</title>', 'הופק ב-28.12.2026']) expect(frame.srcdoc).toContain(text)
  })
  it('asks the frame to print once it is ready, and time alone never removes it', async () => {
    const { frame, listenerCount, posted, printing, run, say } = await print()
    expect(posted).not.toHaveBeenCalled()
    await say({ printable: true })
    const remove = await printing
    expect(posted.mock.calls.map(([message]) => message)).toEqual([{ print: run }])
    // A sealed frame has no origin, so the browser drops a message to any other target.
    expect(posted.mock.calls[0][1]).toSatisfy((target: unknown) => target === '*' || (target as WindowPostMessageOptions)?.targetOrigin === '*')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(frame.remove).not.toHaveBeenCalled()
    remove()
    expect(frame.remove).toHaveBeenCalledTimes(1)
    expect(listenerCount()).toBe(0)
  })
  it.each(['pointerdown', 'keydown'])('removes the frame and gives the window its name back at the first %s after printing', async (name) => {
    const { frame, page, touch, listenerCount, printing, say } = await print()
    touch(name)
    expect(frame.remove).not.toHaveBeenCalled()
    await say({ printable: true })
    await printing
    expect([page.title, frame.remove.mock.calls.length]).toEqual(['אירועי דצמבר', 0])
    touch(name)
    expect([page.title, frame.remove.mock.calls.length]).toEqual(['יהפ״ץ', 1])
    expect(listenerCount()).toBe(0)
  })
  it('does nothing when it is told to remove the frame again, also to a name the window got since', async () => {
    const { frame, page, touch, printing, say } = await print()
    await say({ printable: true })
    const remove = await printing
    touch('pointerdown')
    page.title = 'מסך אחר'
    expect(remove).not.toThrow()
    expect([page.title, frame.remove.mock.calls.length]).toEqual(['מסך אחר', 1])
  })
  it('ignores another window, another run and a message that does not say it can be printed', async () => {
    const { posted, outcome, run, say } = await print()
    await say({ printable: true }, {})
    await say({ printable: true, run: run + 1 })
    await say({ ready: true })
    expect(posted).not.toHaveBeenCalled()
    expect(outcome).not.toHaveBeenCalled()
  })
  it('gives the printed page its maps and photos before it is printed', async () => {
    const { posted, outcome, run, say } = await print()
    await say({ ask: { id: 1, kind: 'gallery' } })
    expect(posted.mock.calls).toEqual([[{ run, answer: { id: 1, problem: 'אין' } }, '*']])
    expect(outcome).not.toHaveBeenCalled()
  })
  it('prints also when the page reports an error, which the screen already showed', async () => {
    const { frame, posted, printing, outcome, run, say } = await print()
    await say({ error: 'x is not defined' })
    expect(outcome).not.toHaveBeenCalled()
    expect(frame.remove).not.toHaveBeenCalled()
    await say({ printable: true })
    await expect(printing).resolves.toBeTypeOf('function')
    expect(posted.mock.calls.map(([message]) => message)).toEqual([{ print: run }])
  })
  it('gives up after 10 seconds without an answer, and leaves nothing behind', async () => {
    const { frame, listenerCount, posted, outcome, say } = await print()
    await vi.advanceTimersByTimeAsync(9_900)
    expect(outcome).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(100)
    expect(outcome).toHaveBeenCalledWith(expect.any(ReportError))
    expect(frame.remove).toHaveBeenCalledTimes(1)
    expect(listenerCount()).toBe(0)
    await say({ printable: true })
    expect(posted).not.toHaveBeenCalled()
  })
})
