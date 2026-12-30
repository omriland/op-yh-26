import { describe, expect, it } from 'vitest'
import type { FrameData } from './pageData'
import { reportDocument } from './reportFrame'

const data: FrameData = {
  sum: { kind: 'total', label: 'סיכום', names: { events: 'אירועים' }, values: { events: 12 }, previous: { events: null }, previousText: '' },
  fuel: { kind: 'missing', label: 'צריכת דלק' },
  list: {
    kind: 'list', source: 'events', label: 'אירועים', names: ['מספר', 'סוג', 'מיקום'], total: 2,
    rows: [{ values: [1041, 'תאונה', 'כביש 6 צפון, אחרי מחלף <קסם> לכיוון ירושלים'] }, { values: [987, '', 'כביש 2'] }],
  },
}

function fakeElement(dataset: Record<string, string>) {
  const attributes: Record<string, string> = {}
  return {
    dataset, attributes, textContent: '', innerHTML: '',
    classList: { add: () => {} },
    style: { setProperty: () => {} },
    setAttribute: (name: string, value: string) => (attributes[name] = value),
    removeAttribute: (name: string) => delete attributes[name],
    querySelectorAll: () => [],
  }
}
type FakeElement = ReturnType<typeof fakeElement>

type Message = { source: unknown; data: unknown }

/** Runs the script of the page on elements that stand for its HTML. Returns what it told the app, and a way to send it a message. */
function openPage(elements: FakeElement[], headings: FakeElement[] = []) {
  const told: Record<string, unknown>[] = []
  const hearing: ((message: Message) => void)[] = []
  const parent = { postMessage: (message: Record<string, unknown>) => told.push(message) }
  let start = () => {}
  const having = (name: string) => elements.filter(({ dataset }) => name in dataset)
  class FakeNode {
    focus() {}
    remove() {}
    querySelectorAll() {}
  }
  const browser = {
    window: {
      addEventListener: (name: string, listener: (message: Message) => void) => {
        if (name === 'message') hearing.push(listener)
      },
    },
    parent,
    document: {
      addEventListener: (name: string, listener: () => void) => {
        if (name === 'DOMContentLoaded') start = listener
      },
      querySelectorAll: (selector: string) => selector === 'h1' ? headings : having(selector.match(/^\[data-(\w+)\]/)![1]),
      createTreeWalker: () => ({ nextNode: () => null }),
    },
    Document: class extends FakeNode {},
    Element: class extends FakeNode {},
    HTMLElement: class extends FakeNode {},
    SVGElement: class extends FakeNode {},
    ShadowRoot: class extends FakeNode {},
    MutationObserver: class {
      observe() {}
    },
    NodeFilter: { SHOW_TEXT: 4 },
    getComputedStyle: () => ({ getPropertyValue: () => '', fontSize: '16px' }),
    setTimeout: (work: () => void) => work(),
  }
  const html = reportDocument('', data, [], 7)
  const script = html.slice(html.indexOf('<script>') + '<script>'.length, html.indexOf('</script>'))
  new Function(...Object.keys(browser), script)(...Object.values(browser))
  start()
  const send = (data: unknown, source: unknown = parent) => hearing.forEach((listener) => listener({ source, data }))
  return { told, send }
}
const drawPage = (elements: FakeElement[]) => openPage(elements).told

describe('a query that no longer exists, on the page', () => {
  it.each(['fuel.km', 'fuel.km.change', 'fuel.0.1', 'fuel.0.label'])('shows a dash that opens nothing for %s, next to a number that still works', (path) => {
    const missing = fakeElement({ n: path })
    const real = fakeElement({ n: 'sum.events' })
    const told = drawPage([missing, real])
    expect([missing.textContent, missing.dataset.show, missing.attributes.role]).toEqual(['—', undefined, undefined])
    expect([real.textContent, real.dataset.show, real.attributes.role]).toEqual(['12', 'sum.events', 'button'])
    expect(told).toEqual([{ run: 7, ready: true, strangeNumbers: [] }])
  })
  it.each(['bars', 'line', 'donut', 'table'])('says so in place of a chart (%s)', (kind) => {
    const box = fakeElement({ chart: kind, q: 'fuel' })
    const told = drawPage([box])
    expect(box.innerHTML + box.textContent).toContain('הנתון הזה כבר לא קיים במערכת')
    expect(told).toEqual([{ run: 7, ready: true, strangeNumbers: [] }])
  })
  it('still reports a query that was never in the report', () => {
    expect(drawPage([fakeElement({ n: 'other.km' })])).toContainEqual({ run: 7, error: expect.stringContaining('other') })
  })
})

describe('a table on the page', () => {
  it('keeps a number, a name and an empty cell in one line, and lets only long words go down to another', () => {
    const box = fakeElement({ chart: 'table', q: 'list' })
    drawPage([box])
    const cells = [...box.innerHTML.matchAll(/<td ?(.*?)>(.*?)<\/td>/g)].map(([, how, text]) => [text, how])
    expect(cells).toEqual([
      ['1,041', 'class="r-short"'],
      ['תאונה', 'class="r-short"'],
      ['כביש 6 צפון, אחרי מחלף &lt;קסם&gt; לכיוון ירושלים', ''],
      ['987', 'class="r-short"'],
      ['—', 'class="r-short"'],
      ['כביש 2', 'class="r-short"'],
    ])
  })
})

describe('a new name for the report, on the page', () => {
  const rename = { from: 'ישן', to: 'חדש <b>' }
  function openWithHeadings() {
    const headings = ['ישן', 'ישן מאוד'].map((textContent) => Object.assign(fakeElement({}), { textContent }))
    return { ...openPage([], headings), texts: () => headings.map(({ textContent }) => textContent) }
  }

  it('changes only the headings that say the old name', () => {
    const { send, texts } = openWithHeadings()
    send({ run: 7, rename })
    expect(texts()).toEqual(['חדש <b>', 'ישן מאוד'])
  })
  it('ignores another window and another run', () => {
    const { send, texts } = openWithHeadings()
    send({ run: 7, rename }, {})
    send({ run: 8, rename })
    expect(texts()).toEqual(['ישן', 'ישן מאוד'])
  })
})
