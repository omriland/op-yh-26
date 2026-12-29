/**
 * Shows a report's page in a sealed frame. The page is code that Claude wrote, so it gets no
 * network, no access to the app or to the session, and only messages to talk with it.
 */
import { asHtmlText } from './htmlText'
import type { FrameData } from './pageData'
import type { PageParts } from './pageParts'
import printScript from './pagePrint.js?raw'
import printStyle from './pagePrint.css?raw'
import pageRuntime from './pageRuntime.js?raw'
import pageStyle from './pageStyle.css?raw'

const PAGE_TIMEOUT_MS = 8000
const SHOWN_CLASS = 'report-page--shown'
const PAGE_POLICY =
  "default-src 'none';script-src 'unsafe-inline';style-src 'unsafe-inline';img-src data:;font-src data:;form-action 'none';base-uri 'none'"

type PageMessage = { run: number; error?: string; show?: string; ready?: boolean; strangeNumbers?: string[]; ask?: { id?: unknown }; open?: unknown }

export type OpenedPage = {
  /** What went wrong while the page was drawn. Empty when it works. */
  errors: string[]
  /** Numbers on the page that the system does not know. */
  strangeNumbers: string[]
  /** Brings the page into sight. Until then nothing in it can be reached. */
  show: () => void
  /** False while something covers the page: the keyboard and screen readers skip it, and it is still drawn. */
  setReachable: (isReachable: boolean) => void
  /** The report got another name: a heading that says the old one says the new one. */
  rename: (from: string, to: string) => void
  close: () => void
}

type FontFace = { family: string; file: string; weight: string; range?: string }
const FONTS: FontFace[] = [
  { family: 'Digits', file: 'jetbrains-mono-latin-variable', weight: '100 800', range: 'U+0030-0039' },
  ...['400', '500', '600', '700'].map((weight) => ({ family: 'Plex', file: `ibm-plex-sans-hebrew-hebrew-${weight}-normal`, weight })),
]

function asBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

async function fontRule({ family, file, weight, range }: FontFace): Promise<string> {
  const answer = await fetch(`/fonts/${file}.woff2`)
  if (!answer.ok) throw new Error(`font ${file}`)
  const source = `data:font/woff2;base64,${asBase64(new Uint8Array(await answer.arrayBuffer()))}`
  return `@font-face{font-family:${family};font-weight:${weight};${range ? `unicode-range:${range};` : ''}src:url(${source}) format("woff2")}`
}

let fontRules: Promise<string> | null = null
/** The frame has no network, so the app's fonts travel inside the page. Without them it uses the computer's. */
export function readFonts(): Promise<string> {
  fontRules ??= Promise.all(FONTS.map(fontRule)).then((rules) => rules.join('')).catch(() => {
    fontRules = null
    return ''
  })
  return fontRules
}

/** A value inside a script tag: nothing in it can end the script. */
const inScript = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, ' ')

/** A part of the page that its own document cannot see into, where a frame could hide from pageRuntime.js. */
const HIDDEN_PART = /shadowrootmode/gi

/** What a printed report says beside its page: the name of the file, and lines under the page. */
export type PrintNotes = { title: string; lines: string[] }

export function reportDocument(page: string, data: FrameData, knownNumbers: string[], run: number, fonts = '', print?: PrintNotes): string {
  const title = print ? `<title>${asHtmlText(print.title)}</title>` : ''
  const style = `${fonts}${pageStyle}${print ? printStyle : ''}`
  const notes = print ? `<footer class="r-print-notes">${print.lines.map((line) => `<p>${asHtmlText(line)}</p>`).join('')}</footer>` : ''
  const startPrint = print ? `${printScript}\nstartPrintPage(${run})\n` : ''
  const start = `${startPrint}${pageRuntime}\nstartReportPage(${inScript(data)}, ${inScript(knownNumbers)}, ${run})`
  return `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${PAGE_POLICY}"><meta name="viewport" content="width=device-width,initial-scale=1">${title}<style>${style}</style><script>${start}</script></head><body>${page.replace(HIDDEN_PART, 'data-removed')}${notes}</body></html>`
}

let lastRun = 0
/** Tells the messages of one frame from those of another. */
export const nextRun = () => ++lastRun

/** A page asks for a map or a gallery, and gets it back under the number of its ask. */
export async function answerPage(frame: HTMLIFrameElement, run: number, ask: { id?: unknown }, parts: PageParts, patienceMs?: number): Promise<void> {
  const answer = await parts.answer(ask, patienceMs)
  frame.contentWindow?.postMessage({ run, answer: { ...answer, id: ask.id } }, '*')
}

type OpenPageOptions = {
  box: HTMLElement
  page: string
  data: FrameData
  knownNumbers: string[]
  /** The manager clicked a number: "sum.events" or "byLead.0.1". */
  onShow: (path: string) => void
  /** The app's side of the maps and the galleries in the page. */
  parts: PageParts
  /** The manager clicked an event on a map or a photo. */
  onOpen: (opened: unknown) => void
}

/** Adds the page to `box` out of sight, and resolves once it is drawn or has failed. The caller shows or closes it. */
export async function openReportPage({ box, page, data, knownNumbers, onShow, parts, onOpen }: OpenPageOptions): Promise<OpenedPage> {
  const fonts = await readFonts()
  const run = nextRun()
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.title = 'הדוח'
  // The class keeps the page, with its names and numbers, out of PostHog's recordings.
  frame.className = 'report-page ph-no-capture'
  // Not `inert` and not `visibility: hidden`: Safari decides whether a frame can scroll while it is
  // drawn, and a frame that was closed to the mouse then stays without scrolling after it is shown.
  const setReachable = (isReachable: boolean) => {
    frame.tabIndex = isReachable ? 0 : -1
    frame.ariaHidden = isReachable ? null : 'true'
  }
  setReachable(false)
  let isShown = false

  return new Promise((resolve) => {
    const errors: string[] = []
    const finish = (strangeNumbers: string[]) => {
      clearTimeout(timeout)
      resolve({ errors: [...new Set(errors)], strangeNumbers, show, setReachable, rename, close })
    }
    const hear = (event: MessageEvent<PageMessage>) => {
      if (event.source !== frame.contentWindow || event.data?.run !== run) return
      const { error, show: clicked, ready, strangeNumbers, ask, open } = event.data
      if (typeof error === 'string') errors.push(error)
      if (typeof clicked === 'string' && isShown) onShow(clicked)
      if (open && isShown) onOpen(open)
      if (ask) void answerPage(frame, run, ask, parts)
      if (ready) finish(Array.isArray(strangeNumbers) ? strangeNumbers.map(String) : [])
    }
    const show = () => {
      isShown = true
      setReachable(true)
      frame.classList.add(SHOWN_CLASS)
    }
    const rename = (from: string, to: string) => frame.contentWindow?.postMessage({ run, rename: { from, to } }, '*')
    const close = () => {
      window.removeEventListener('message', hear)
      frame.remove()
    }
    const timeout = window.setTimeout(() => {
      errors.push('הדף לא סיים להיטען')
      finish([])
    }, PAGE_TIMEOUT_MS)
    window.addEventListener('message', hear)
    frame.srcdoc = reportDocument(page, data, knownNumbers, run, fonts)
    box.append(frame)
  })
}
