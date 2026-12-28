import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChatTurn } from '../../../../supabase/functions/_shared/reportCompose'
import { israelToday } from '../../../lib/availability'
import { composeReport } from '../../../lib/reportBuilder/composeReport'
import type { ComposeProgress, Trial } from '../../../lib/reportBuilder/composeReport'
import { filterText, recordsBehind, withMissing } from '../../../lib/reportBuilder/pageData'
import type { RecordsRequest } from '../../../lib/reportBuilder/pageData'
import { isFilterNamed } from '../../../lib/reportBuilder/report'
import type { Report } from '../../../lib/reportBuilder/report'
import { askForReport, readReportNumbers, readReportVocab } from '../../../lib/reportBuilder/reportApi'
import type { ReportNumbers } from '../../../lib/reportBuilder/reportApi'
import { ReportError } from '../../../lib/reportBuilder/reportError'
import { openReportPage } from '../../../lib/reportBuilder/reportFrame'
import type { OpenedPage } from '../../../lib/reportBuilder/reportFrame'
import { hrefWithReport, reportIdIn } from '../../../lib/reportBuilder/reportLink'
import { readSavedReport, readSavedReports, reportFromSaved } from '../../../lib/reportBuilder/savedReports'
import type { Sharing } from '../../../lib/reportBuilder/savedReports'
import { copyTitle, isSaved, savedAfterChange } from '../../../lib/reportBuilder/savedState'
import { knownNumbers, writtenNumbers } from '../../../lib/reportBuilder/strangeNumbers'
import { useSavedAs } from './saved/useSavedAs'

const FAILED = 'הבקשה לא הצליחה. הדוח לא השתנה, ואפשר לנסות שוב.'
const STOPPED = 'עצרתי. הדוח נשאר כמו שהיה.'
const FIRST_STAGE = 'קורא את הבקשה'
const PAGE_BROKE = 'השינוי לא הצליח. הדוח נשאר כמו שהיה.'
const OPENING = 'פותח את הדוח'
const NOT_OPENED = 'הדוח לא נפתח. נסו שוב בעוד רגע.'
const NOT_THERE = 'הדוח נמחק, או שהוא כבר לא משותף איתך.'
const BECAME_A_COPY = 'השינוי נעשה בעותק שלך, והדוח המקורי לא השתנה. כדי לשמור את העותק, לחצו על שמירה.'

function openedText(report: Report, isBroken: boolean, sharedBy: string | null): string {
  const missing = (report.missing ?? []).map(({ label }) => `„${label}”`)
  return [
    sharedBy ? `פתחתי דוח ששותף איתך, מאת ${sharedBy}. אפשר לבקש כל שינוי, והוא ייעשה בעותק שלך.` : 'פתחתי את הדוח, עם הנתונים של עכשיו. אפשר לבקש כל שינוי.',
    missing.length > 0 ? `המערכת כבר לא מכירה חלק ממה שהיה בו: ${missing.join(', ')}.` : '',
    isBroken ? 'חלק מהדוח לא הוצג כמו שצריך. אפשר לבקש ממני לתקן.' : '',
  ].filter(Boolean).join(' ')
}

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
type DrawOptions = { numbers?: ReportNumbers; /** Shows it with its errors: a saved report has no better version to stay on. */ mayBeBroken?: boolean }

const messageOf = (error: unknown) => (error instanceof ReportError ? error.message : FAILED)
const asChat = (messages: BuilderMessage[]): ChatTurn[] =>
  messages.map(({ from, text }) => ({ role: from === 'manager' ? 'user' : 'assistant', text }))

const showInAddress = (id: string | null) => window.history.replaceState(window.history.state, '', hrefWithReport(window.location.href, id))

let lastId = 0
const nextId = () => ++lastId

type ReportBuilderOptions = {
  myId: string
  isReportCovered: boolean
  onProblem: (message: string) => void
  onNotice: (message: string) => void
}

/** The conversation, the report on screen, every version of it, and the saved report it belongs to. */
export function useReportBuilder({ myId, isReportCovered, onProblem, onNotice }: ReportBuilderOptions) {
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
  const { savedAs, setSavedAs, belongTo, isSaving, store } = useSavedAs(onProblem)

  useEffect(
    () => () => {
      work.current?.abort()
      shownPage.current?.close()
    },
    [],
  )

  /** Draws a report out of sight, with its numbers as of now or with the ones it already has. */
  const draw = useCallback(async (report: Report, { numbers: readyNumbers, mayBeBroken }: DrawOptions = {}): Promise<Trial<DrawnReport>> => {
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
      data: withMissing(numbers.data, report.missing),
      knownNumbers: known,
      onShow: (path) => setRecords((open) => recordsBehind(path, numbers.queries, numbers.data) ?? open),
    })
    if (opened.errors.length > 0 && !mayBeBroken) {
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

  /** From the first change on, a report that somebody else shared is the manager's own copy. */
  function letGoOfOthers() {
    if (savedAs && !savedAs.isMine) onNotice(BECAME_A_COPY)
    setSavedAs(savedAfterChange)
  }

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
        letGoOfOthers()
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
      const { drawn } = await draw(report, { numbers })
      if (turn.signal.aborted) drawn?.opened.close()
      else if (drawn) {
        show(drawn)
        letGoOfOthers()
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

  /** Opens a saved report with the numbers of now. */
  async function openSaved(id: string) {
    startOver()
    const turn = new AbortController()
    work.current = turn
    setProgress({ reply: '', stage: OPENING })
    try {
      const [row, all, vocab] = await Promise.all([readSavedReport(id), readSavedReports(myId), readReportVocab()])
      const card = all.find((saved) => saved.id === id)
      if (!row || !card) throw new ReportError(NOT_THERE)
      const report = reportFromSaved(row, vocab)
      const { drawn } = await draw(report, { mayBeBroken: true })
      if (turn.signal.aborted) {
        drawn?.opened.close()
        return
      }
      if (!drawn) throw new ReportError(NOT_OPENED)
      show(drawn)
      belongTo({ id, isMine: card.isMine, ownerName: card.ownerName, sharing: card.sharing, report })
      say({ from: 'claude', text: openedText(report, drawn.opened.errors.length > 0, card.isMine ? null : card.ownerName), version: drawn.version })
    } catch (error) {
      if (!turn.signal.aborted) onProblem(messageOf(error))
    } finally {
      if (work.current === turn) {
        work.current = null
        setProgress(null)
      }
    }
  }

  /** A new name changes nothing on the page, so the report stays as it is drawn. */
  function rename(title: string): Report | null {
    if (!version) return null
    const renamed = { ...version, report: { ...version.report, data: { ...version.report.data, title } } }
    setVersion(renamed)
    setMessages((all) => all.map((message) => (message.version === version ? { ...message, version: renamed } : message)))
    return renamed.report
  }

  async function save(sharing?: Sharing): Promise<boolean> {
    return version ? store(version.report, savedAs, sharing) : false
  }

  /** The manager's own copy of a report that somebody shared, saved at once. */
  async function copy(): Promise<boolean> {
    const report = version && rename(copyTitle(version.report.data.title))
    if (!report) return false
    setSavedAs(null)
    return store(report, null)
  }

  // A link to a report opens it once. Read before the address starts to follow the report on screen.
  const linkedId = useRef<string | null>(null)
  const openLinked = useRef(openSaved)
  useEffect(() => {
    linkedId.current ??= reportIdIn(window.location.href)
    if (linkedId.current) void openLinked.current(linkedId.current)
    return () => showInAddress(null)
  }, [])
  const savedId = savedAs?.id ?? null
  useEffect(() => showInAddress(savedId), [savedId])

  function startOver() {
    belongTo(null)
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
    savedAs,
    isSaving,
    isUnsaved: version !== null && !isSaved(savedAs, version.report),
    openSaved,
    rename,
    save,
    copy,
    ask,
    stop,
    undo,
    goTo,
    removeFilter,
    startOver,
    closeRecords: () => setRecords(null),
  }
}
