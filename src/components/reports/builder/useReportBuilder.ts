import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChatTurn } from '../../../../supabase/functions/_shared/reportCompose'
import { israelToday } from '../../../lib/availability'
import { composeReport } from '../../../lib/reportBuilder/composeReport'
import type { ComposeProgress, Trial } from '../../../lib/reportBuilder/composeReport'
import type { MapCoverage } from '../../../lib/reportBuilder/mapNotes'
import { filterText, recordsBehind, withMissing } from '../../../lib/reportBuilder/pageData'
import type { RecordsRequest } from '../../../lib/reportBuilder/pageData'
import { createPageParts } from '../../../lib/reportBuilder/pageParts'
import type { ChosenRecords, PageParts } from '../../../lib/reportBuilder/pageParts'
import { isFilterNamed, retitled } from '../../../lib/reportBuilder/report'
import type { Report } from '../../../lib/reportBuilder/report'
import { askForReport, readReportNumbers, readReportVocab } from '../../../lib/reportBuilder/reportApi'
import type { ReportNumbers } from '../../../lib/reportBuilder/reportApi'
import { ReportError } from '../../../lib/reportBuilder/reportError'
import { openReportPage } from '../../../lib/reportBuilder/reportFrame'
import type { OpenedPage } from '../../../lib/reportBuilder/reportFrame'
import { partReaders } from '../../../lib/reportBuilder/reportMedia'
import { hrefWithReport, reportIdIn } from '../../../lib/reportBuilder/reportLink'
import { readSavedReport, readSavedReports, reportFromSaved, withoutName } from '../../../lib/reportBuilder/savedReports'
import type { Sharing } from '../../../lib/reportBuilder/savedReports'
import { copyTitle, isSaved, savedAfterChange } from '../../../lib/reportBuilder/savedState'
import { knownNumbers, writtenNumbers } from '../../../lib/reportBuilder/strangeNumbers'
import type { ListedVersion } from '../../../lib/reportBuilder/versionList'
import { useSavedAs } from './saved/useSavedAs'

const FAILED = 'הבקשה לא הצליחה. הדוח לא השתנה, ואפשר לנסות שוב.'
const STOPPED = 'עצרתי. הדוח נשאר כמו שהיה.'
const FIRST_STAGE = 'קורא את הבקשה'
const PAGE_BROKE = 'השינוי לא הצליח. הדוח נשאר כמו שהיה.'
const OPENING = 'פותח את הדוח'
const NOT_OPENED = 'הדוח לא נפתח. נסו שוב בעוד רגע.'
const AS_OPENED = 'הדוח כמו שנפתח'
const NOT_THERE = 'הדוח נמחק, או שהוא כבר לא משותף איתך.'
const MAX_QUERY_CHARS = 300
const BECAME_A_COPY = 'השינוי נעשה בעותק שלך, והדוח המקורי לא השתנה. כדי לשמור את העותק, לחצו על שמירה.'

function openedText(report: Report, isBroken: boolean, sharedBy: string | null): string {
  const missing = (report.missing ?? []).map(({ label }) => `„${label}”`)
  return [
    sharedBy ? `פתחתי דוח ששותף איתך, מאת ${sharedBy}. אפשר לבקש כל שינוי, והוא ייעשה בעותק שלך.` : 'פתחתי את הדוח, עם הנתונים של עכשיו. אפשר לבקש כל שינוי.',
    missing.length > 0 ? `המערכת כבר לא מכירה חלק ממה שהיה בו: ${missing.join(', ')}.` : '',
    isBroken ? 'חלק מהדוח לא הוצג כמו שצריך. אפשר לבקש ממני לתקן.' : '',
  ].filter(Boolean).join(' ')
}

/** What does not work in a saved report, for Claude to mend when the manager asks. */
function openedBackground({ missing = [] }: Report, errors: string[]): string | undefined {
  const lines = [
    // First, because a long message is cut at its end.
    ...errors.map((error) => `- שגיאה בדף: ${error}`),
    ...missing.map(({ id, query }) => `- השאילתה ${id} כבר לא מוכרת במערכת, והדף עוד מציג אותה: ${JSON.stringify(query).slice(0, MAX_QUERY_CHARS)}`),
  ]
  return lines.length > 0 ? `פתחתי דוח שמור. מה שלא עובד בו:\n${lines.join('\n')}` : undefined
}

/** A report as it was at one moment, with its numbers. Going back to it shows exactly what was there. */
export type ReportVersion = {
  id: number
  report: Report
  numbers: ReportNumbers
  /** Its maps and galleries, as they are now on the screen. */
  parts: PageParts
  /** Numbers on the page that the system does not know. */
  strangeNumbers: string[]
  /** It was shown although something in it fails: a saved report has no better version to stay on. */
  isBroken: boolean
}
export type BuilderMessage = {
  id: number
  from: 'manager' | 'claude'
  text: string
  version?: ReportVersion
  /** What Claude is told before this message, and the manager is not. */
  background?: string
}
type DrawnReport = { version: ReportVersion; opened: OpenedPage }
/** `ready`: a version that was already on the screen, with its numbers and its maps as they were. */
type DrawOptions = { ready?: Pick<ReportVersion, 'numbers' | 'parts'>; mayBeBroken?: boolean }

const messageOf = (error: unknown) => (error instanceof ReportError ? error.message : FAILED)
const asChat = (messages: BuilderMessage[]): ChatTurn[] =>
  messages.flatMap(({ from, text, background }): ChatTurn[] => [
    ...(background ? [{ role: 'user' as const, text: background }] : []),
    { role: from === 'manager' ? 'user' : 'assistant', text },
  ])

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
  /** Every version that was made here, in order. */
  const [versions, setVersions] = useState<ListedVersion<ReportVersion>[]>([])
  const [progress, setProgress] = useState<ComposeProgress | null>(null)
  /** Another version is being drawn. A request written meanwhile waits in its box. */
  const [isSwitching, setIsSwitching] = useState(false)
  const [records, setRecords] = useState<RecordsRequest | ChosenRecords | null>(null)
  /** The maps of each version. A map is read after its page is drawn, and may be behind a tab. */
  const [mapsOf, setMapsOf] = useState<ReadonlyMap<PageParts, MapCoverage[]>>(new Map())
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
  const draw = useCallback(async (report: Report, { ready, mayBeBroken }: DrawOptions = {}): Promise<Trial<DrawnReport>> => {
    const today = israelToday()
    let numbers: ReportNumbers
    try {
      numbers = ready?.numbers ?? (await readReportNumbers(report.data, today))
    } catch (error) {
      if (error instanceof ReportError && error.details.repairHint) return { drawn: null, problems: [error.details.repairHint] }
      throw error
    }
    if (!pagesRef.current) throw new ReportError(FAILED)
    const dates = [today, ...numbers.queries.flatMap(({ from, to, previous }) => [from, to, previous?.from ?? '', previous?.to ?? ''])]
    const known = knownNumbers(report, numbers.data, dates)
    const parts: PageParts = ready?.parts ?? createPageParts(numbers.queries, partReaders, (maps) => setMapsOf((all) => new Map(all).set(parts, maps)))
    const opened = await openReportPage({
      box: pagesRef.current,
      page: report.page,
      data: withMissing(numbers.data, report.missing),
      knownNumbers: known,
      onShow: (path) => setRecords((open) => recordsBehind(path, numbers.queries, numbers.data) ?? open),
      parts,
      onOpen: (chosen) => setRecords((open) => parts.behind(chosen) ?? open),
    })
    if (opened.errors.length > 0 && !mayBeBroken) {
      opened.close()
      return { drawn: null, problems: opened.errors }
    }
    const strangeNumbers = [...new Set([...writtenNumbers(report.page, known), ...opened.strangeNumbers])]
    return { drawn: { opened, version: { id: nextId(), report, numbers, parts, strangeNumbers, isBroken: opened.errors.length > 0 } }, problems: [] }
  }, [])

  const show = useCallback(({ opened, version: next }: DrawnReport) => {
    shownPage.current?.close()
    shownPage.current = opened
    opened.show()
    setVersion(next)
  }, [])

  useEffect(() => shownPage.current?.setReachable(!isReportCovered), [version, isReportCovered])

  const say = (message: Omit<BuilderMessage, 'id'>) => setMessages((all) => [...all, { ...message, id: nextId() }])

  const list = (made: ReportVersion, cause: string, before: ReportVersion | null) => setVersions((all) => [...all, { version: made, cause, before }])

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
        list(drawn.version, request, version)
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
  async function change(report: Report, options: DrawOptions, onShown: (shown: ReportVersion) => void) {
    if (work.current) return
    const turn = new AbortController()
    work.current = turn
    setIsSwitching(true)
    try {
      const { drawn } = await draw(report, options)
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
    if (previous) void change(previous.report, { ready: previous, mayBeBroken: previous.isBroken }, () => setPast(past.slice(0, -1)))
  }

  function goTo(chosen: ReportVersion) {
    const { report, isBroken } = chosen
    if (!version || report === version.report) return
    void change(report, { ready: chosen, mayBeBroken: isBroken }, () => setPast([...past, version]))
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
    void change({ ...report, data: { ...report.data, filters } }, { mayBeBroken: version.isBroken }, (made) => {
      const name = filterText(report.data.filters[index])
      setPast([...past, version])
      list(made, `הסרת הסינון „${name}”`, version)
      say({ from: 'claude', text: `הסינון „${name}” הוסר.`, version: made })
    })
    return 'here'
  }

  /** Draws what can be drawn: a query about somebody who is no longer in the system is put aside. */
  async function drawSaved(report: Report): Promise<Trial<DrawnReport>> {
    try {
      return await draw(report, { mayBeBroken: true })
    } catch (error) {
      const name = error instanceof ReportError ? error.details.unknownName : undefined
      const rest = name ? withoutName(report, name) : report
      if (rest.data.queries.length === report.data.queries.length) throw error
      return drawSaved(rest)
    }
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
      const { drawn } = await drawSaved(reportFromSaved(row, vocab))
      if (turn.signal.aborted) {
        drawn?.opened.close()
        return
      }
      if (!drawn) throw new ReportError(NOT_OPENED)
      show(drawn)
      list(drawn.version, AS_OPENED, null)
      const { opened: { errors }, version: { report } } = drawn
      belongTo({ id, isMine: card.isMine, ownerName: card.ownerName, sharing: card.sharing, report })
      say({
        from: 'claude',
        text: openedText(report, errors.length > 0, card.isMine ? null : card.ownerName),
        background: openedBackground(report, errors),
        version: drawn.version,
      })
    } catch (error) {
      if (!turn.signal.aborted) onProblem(messageOf(error))
    } finally {
      if (work.current === turn) {
        work.current = null
        setProgress(null)
      }
    }
  }

  /** Every version gets the new name, so going back to one takes back what Claude did and not the name. */
  function rename(title: string) {
    if (!version) return
    const renamed = new Map<Report, Report>()
    const withName = (one: ReportVersion): ReportVersion => {
      const report = renamed.get(one.report) ?? retitled(one.report, title)
      renamed.set(one.report, report)
      return { ...one, report }
    }
    shownPage.current?.rename(version.report.data.title, title)
    setVersion((shown) => shown && withName(shown))
    setPast((all) => all.map(withName))
    setVersions((all) => all.map((listed) => ({ ...listed, version: withName(listed.version), before: listed.before && withName(listed.before) })))
    setMessages((all) => all.map((message) => (message.version ? { ...message, version: withName(message.version) } : message)))
  }

  async function save(sharing?: Sharing): Promise<boolean> {
    return version ? store(version.report, savedAs, sharing) : false
  }

  /** The manager's own copy of a report, saved at once. Until it is saved, the report on the screen stays the original, and nothing else changes it. */
  async function copy(): Promise<boolean> {
    if (!version || work.current) return false
    const turn = new AbortController()
    work.current = turn
    setIsSwitching(true)
    const title = copyTitle(version.report.data.title)
    const isStored = await store(retitled(version.report, title), null)
    if (isStored && !turn.signal.aborted) rename(title)
    if (work.current === turn) work.current = null
    setIsSwitching(false)
    return isStored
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
    setVersions([])
    setProgress(null)
    setRecords(null)
    setMapsOf(new Map())
  }

  return {
    pagesRef,
    messages,
    version,
    versions,
    progress,
    isSwitching,
    records,
    mapsOf,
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
