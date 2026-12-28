import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChatTurn } from '../../../../supabase/functions/_shared/reportCompose'
import { israelToday } from '../../../lib/availability'
import { composeReport } from '../../../lib/reportBuilder/composeReport'
import type { ComposeProgress, Trial } from '../../../lib/reportBuilder/composeReport'
import { filterText, recordsBehind } from '../../../lib/reportBuilder/pageData'
import type { RecordsRequest } from '../../../lib/reportBuilder/pageData'
import { isFilterNamed } from '../../../lib/reportBuilder/report'
import type { Report } from '../../../lib/reportBuilder/report'
import { askForReport, readReportNumbers, readReportVocab } from '../../../lib/reportBuilder/reportApi'
import type { ReportNumbers } from '../../../lib/reportBuilder/reportApi'
import { ReportError } from '../../../lib/reportBuilder/reportError'
import { openReportPage } from '../../../lib/reportBuilder/reportFrame'
import type { OpenedPage } from '../../../lib/reportBuilder/reportFrame'
import { knownNumbers, writtenNumbers } from '../../../lib/reportBuilder/strangeNumbers'

const FAILED = 'הבקשה לא הצליחה. הדוח לא השתנה, ואפשר לנסות שוב.'
const STOPPED = 'עצרתי. הדוח נשאר כמו שהיה.'
const FIRST_STAGE = 'קורא את הבקשה'
const PAGE_BROKE = 'השינוי לא הצליח. הדוח נשאר כמו שהיה.'

/** A report as it was at one moment, with its numbers. Going back to it shows exactly what was there. */
export type ReportVersion = {
  id: number
  report: Report
  numbers: ReportNumbers
  /** Numbers on the page that the system does not know. */
  strangeNumbers: string[]
}
export type BuilderMessage = { id: number; from: 'manager' | 'claude'; text: string; version?: ReportVersion }
type DrawnReport = { version: ReportVersion; opened: OpenedPage }

const messageOf = (error: unknown) => (error instanceof ReportError ? error.message : FAILED)
const asChat = (messages: BuilderMessage[]): ChatTurn[] =>
  messages.map(({ from, text }) => ({ role: from === 'manager' ? 'user' : 'assistant', text }))

let lastId = 0
const nextId = () => ++lastId

/** The conversation, the report on screen and every version of it. */
export function useReportBuilder(onProblem: (message: string) => void, isReportCovered: boolean) {
  /** Where the sealed pages are drawn. It stays on the screen for as long as the builder does. */
  const pagesRef = useRef<HTMLDivElement>(null)
  const [messages, setMessages] = useState<BuilderMessage[]>([])
  const [version, setVersion] = useState<ReportVersion | null>(null)
  const [past, setPast] = useState<ReportVersion[]>([])
  const [progress, setProgress] = useState<ComposeProgress | null>(null)
  /** Another version is being drawn. A request written meanwhile waits in its box. */
  const [isSwitching, setIsSwitching] = useState(false)
  const [records, setRecords] = useState<RecordsRequest | null>(null)
  const shownPage = useRef<OpenedPage | null>(null)
  const work = useRef<AbortController | null>(null)

  useEffect(
    () => () => {
      work.current?.abort()
      shownPage.current?.close()
    },
    [],
  )

  /** Draws a report out of sight, with its numbers as of now or with the ones it already has. */
  const draw = useCallback(async (report: Report, readyNumbers?: ReportNumbers): Promise<Trial<DrawnReport>> => {
    const today = israelToday()
    let numbers: ReportNumbers
    try {
      numbers = readyNumbers ?? (await readReportNumbers(report.data, today))
    } catch (error) {
      if (error instanceof ReportError && error.repairHint) return { drawn: null, problems: [error.repairHint] }
      throw error
    }
    if (!pagesRef.current) throw new ReportError(FAILED)
    const dates = [today, ...numbers.queries.flatMap(({ from, to, previous }) => [from, to, previous?.from ?? '', previous?.to ?? ''])]
    const known = knownNumbers(report, numbers.data, dates)
    const opened = await openReportPage({
      box: pagesRef.current,
      page: report.page,
      data: numbers.data,
      knownNumbers: known,
      onShow: (path) => setRecords((open) => recordsBehind(path, numbers.queries, numbers.data) ?? open),
    })
    if (opened.errors.length > 0) {
      opened.close()
      return { drawn: null, problems: opened.errors }
    }
    const strangeNumbers = [...new Set([...writtenNumbers(report.page, known), ...opened.strangeNumbers])]
    return { drawn: { opened, version: { id: nextId(), report, numbers, strangeNumbers } }, problems: [] }
  }, [])

  const show = useCallback(({ opened, version: next }: DrawnReport) => {
    shownPage.current?.close()
    shownPage.current = opened
    opened.show()
    setVersion(next)
  }, [])

  useEffect(() => shownPage.current?.setReachable(!isReportCovered), [version, isReportCovered])

  const say = (message: Omit<BuilderMessage, 'id'>) => setMessages((all) => [...all, { ...message, id: nextId() }])

  async function ask(text: string): Promise<void> {
    const request = text.trim()
    if (!request || work.current) return
    const turn = new AbortController()
    work.current = turn
    say({ from: 'manager', text: request })
    setProgress({ reply: '', stage: FIRST_STAGE })
    try {
      const { reply, drawn } = await composeReport<DrawnReport>({
        request,
        chat: asChat(messages),
        current: version?.report ?? null,
        vocab: await readReportVocab(),
        ask: (body, onText) => askForReport(body, turn.signal, onText),
        tryReport: (report) => draw(report),
        onProgress: (next) => {
          if (!turn.signal.aborted) setProgress(next)
        },
      })
      if (turn.signal.aborted) {
        drawn?.opened.close()
        return
      }
      if (drawn) {
        if (version) setPast((all) => [...all, version])
        show(drawn)
      }
      say({ from: 'claude', text: reply, version: drawn?.version })
    } catch (error) {
      if (!turn.signal.aborted) say({ from: 'claude', text: messageOf(error) })
    } finally {
      if (work.current === turn) {
        work.current = null
        setProgress(null)
      }
    }
  }

  function stop() {
    if (!work.current) return
    work.current.abort()
    work.current = null
    setProgress(null)
    say({ from: 'claude', text: STOPPED })
  }

  /** Shows another version. One at a time, and never while Claude works on this one. */
  async function change(report: Report, numbers: ReportNumbers | undefined, onShown: (shown: ReportVersion) => void) {
    if (work.current) return
    const turn = new AbortController()
    work.current = turn
    setIsSwitching(true)
    try {
      const { drawn } = await draw(report, numbers)
      if (turn.signal.aborted) drawn?.opened.close()
      else if (drawn) {
        show(drawn)
        onShown(drawn.version)
      } else onProblem(PAGE_BROKE)
    } catch (error) {
      if (!turn.signal.aborted) onProblem(messageOf(error))
    } finally {
      if (work.current === turn) work.current = null
      setIsSwitching(false)
    }
  }

  function undo() {
    const previous = past.at(-1)
    if (previous) void change(previous.report, previous.numbers, () => setPast(past.slice(0, -1)))
  }

  function goTo({ report, numbers }: ReportVersion) {
    if (!version || report === version.report) return
    void change(report, numbers, () => setPast([...past, version]))
  }

  /** Done here and at once, unless the words of the report name the filter: then Claude corrects them too. */
  function removeFilter(index: number): 'here' | 'by-claude' {
    if (!version) return 'here'
    const { report } = version
    const filters = report.data.filters.filter((_, place) => place !== index)
    if (isFilterNamed(report, index)) {
      void ask(`להסיר את הסינון „${filterText(report.data.filters[index])}”, גם מהכותרות`)
      return 'by-claude'
    }
    void change({ ...report, data: { ...report.data, filters } }, undefined, () => setPast([...past, version]))
    return 'here'
  }

  function startOver() {
    work.current?.abort()
    work.current = null
    shownPage.current?.close()
    shownPage.current = null
    setMessages([])
    setVersion(null)
    setPast([])
    setProgress(null)
    setRecords(null)
  }

  return {
    pagesRef,
    messages,
    version,
    progress,
    isSwitching,
    records,
    canUndo: past.length > 0,
    ask,
    stop,
    undo,
    goTo,
    removeFilter,
    startOver,
    closeRecords: () => setRecords(null),
  }
}
