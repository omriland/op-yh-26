import type { FrameData } from './pageData'
import { ReportError } from './reportError'
import type { PageParts } from './pageParts'
import { answerPage, nextRun, readFonts, reportDocument } from './reportFrame'
import type { PrintNotes } from './reportFrame'

const PRINT_TIMEOUT_MS = 10_000
/** From an ask to its answer. Shorter than the printed page waits, so that it gets the photos that did arrive. */
const ANSWER_WITHIN_MS = 6500
const NOT_PRINTED = 'ה-PDF לא נוצר. נסו שוב.'

type PrintMessage = { run: number; printable?: boolean; height?: number; ask?: { id?: unknown } }
type PrintOptions = { page: string; data: FrameData; parts: PageParts; notes: PrintNotes }

/**
 * Draws the report once more at the width of paper and opens the browser's print window, where it
 * is saved as a PDF. That copy is removed at the next touch of the app, when the window is surely
 * closed, or by the function this resolves with, when the caller moves on before.
 */
export async function printReport({ page, data, parts, notes }: PrintOptions): Promise<() => void> {
  const fonts = await readFonts()
  const run = nextRun()
  const frame = document.createElement('iframe')
  // Sealed like the page on the screen. Without allow-modals the browser ignores print().
  frame.setAttribute('sandbox', 'allow-scripts allow-modals')
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  frame.className = 'report-print ph-no-capture'
  const titleBefore = document.title

  return new Promise((resolve, reject) => {
    let isRemoved = false
    const remove = () => {
      if (isRemoved) return
      isRemoved = true
      clearTimeout(timeout)
      window.removeEventListener('pointerdown', remove, true)
      window.removeEventListener('keydown', remove, true)
      window.removeEventListener('message', hear)
      document.title = titleBefore
      frame.remove()
    }
    const hear = ({ source, data: message }: MessageEvent<PrintMessage>) => {
      if (source !== frame.contentWindow || message?.run !== run) return
      if (message.ask) void answerPage(frame, run, message.ask, parts, Date.now() + ANSWER_WITHIN_MS)
      if (!message.printable) return
      clearTimeout(timeout)
      window.removeEventListener('message', hear)
      // Some phones print the whole window and not the frame, which is then as long as the report.
      frame.style.height = `${Number(message.height) || 0}px`
      // Browsers name the file after the window.
      document.title = notes.title
      frame.contentWindow?.postMessage({ print: run }, '*')
      // The print window covers the app, so the first touch of the app says that it was closed.
      window.addEventListener('pointerdown', remove, true)
      window.addEventListener('keydown', remove, true)
      resolve(remove)
    }
    const timeout = window.setTimeout(() => {
      remove()
      reject(new ReportError(NOT_PRINTED))
    }, PRINT_TIMEOUT_MS)
    window.addEventListener('message', hear)
    frame.srcdoc = reportDocument(page, data, [], run, fonts, notes)
    document.body.append(frame)
  })
}
