import { useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { ArrowUp, BarChart3, MapPinOff, MessageSquare, PanelRightClose, Plus, Square, Table2 } from 'lucide-react'
import { MAX_REQUEST_CHARS } from '../../../../supabase/functions/_shared/reportCompose'
import type { ComposeProgress } from '../../../lib/reportBuilder/composeReport'
import { newMapNotes } from '../../../lib/reportBuilder/mapNotes'
import type { MapCoverage } from '../../../lib/reportBuilder/mapNotes'
import type { PageParts } from '../../../lib/reportBuilder/pageParts'
import { REPORT_KIND_LABELS } from '../../../lib/reportBuilder/report'
import type { Report } from '../../../lib/reportBuilder/report'
import { versionNumber } from '../../../lib/reportBuilder/versionList'
import type { ListedVersion } from '../../../lib/reportBuilder/versionList'
import { Button, IconButton } from '../../ui/Button'
import type { BuilderMessage, ReportVersion } from './useReportBuilder'
import { Working } from './Working'

const FIRST_IDEAS = [
  { kind: 'flexible', text: 'סיכום החודש להנהלה' },
  { kind: 'flexible', text: 'משמרות ואירועים לפי אחמ״ש, החודש' },
  { kind: 'flexible', text: 'באילו ימים ושעות יש הכי הרבה אירועים?' },
  { kind: 'table', text: 'טבלה של מתנדבים: אירועים, משמרות וק״מ ב-30 הימים האחרונים' },
] as const
const NEXT_IDEAS = ['עצב כמו מצגת', 'השווה לחודש הקודם', 'זה עמוס מדי, תפשט']

/** In pixels: more than two lines about a map take. */
const NEAR_THE_END = 160

function KindIcon({ kind }: { kind: Report['data']['kind'] }) {
  const Icon = kind === 'table' ? Table2 : BarChart3
  return <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
}

type VersionCardProps = { version: ReportVersion; number: number; isShown: boolean; isBusy: boolean; onOpen: () => void }
function VersionCard({ version, number, isShown, isBusy, onOpen }: VersionCardProps) {
  const { kind, title } = version.report.data
  return (
    <button type="button" className="report-version" aria-pressed={isShown} disabled={isBusy} onClick={onOpen}>
      <i className="report-version__tile">
        <KindIcon kind={kind} />
      </i>
      <span>
        <span className="t-body-strong">{title}</span>
        <span className="t-caption">
          {REPORT_KIND_LABELS[kind]} · גרסה {number}
        </span>
      </span>
    </button>
  )
}

function FirstIdeas({ onAsk }: { onAsk: (text: string) => void }) {
  return (
    <div className="report-chat__hello">
      <h2 className="t-title">איזה דוח להכין?</h2>
      <p className="report-chat__hint">כתבו במילים שלכם מה תרצו לראות ואיך. אחר כך אפשר לבקש כל שינוי. אפשר גם להתחיל מדוגמה:</p>
      <ul>
        {FIRST_IDEAS.map(({ kind, text }) => (
          <li key={text}>
            <button type="button" onClick={() => onAsk(text)}>
              <KindIcon kind={kind} />
              {text}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

type AskBoxProps = { hasReport: boolean; isBusy: boolean; isWaiting: boolean; onAsk: (text: string) => void; onStop: () => void }
function AskBox({ hasReport, isBusy, isWaiting, onAsk, onStop }: AskBoxProps) {
  const [text, setText] = useState('')
  const canSend = !isBusy && !isWaiting && text.trim() !== ''

  function send(event: FormEvent) {
    event.preventDefault()
    if (!canSend) return
    onAsk(text)
    setText('')
  }
  function sendOnEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) send(event)
  }
  return (
    <form className="report-ask" onSubmit={send}>
      <textarea
        rows={2}
        maxLength={MAX_REQUEST_CHARS}
        aria-label="מה תרצו לראות בדוח?"
        placeholder={hasReport ? 'מה לשנות? עיצוב, סדר, טקסט, נתונים, הכול' : 'למשל: משמרות ואירועים לפי אחמ״ש, החודש'}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={sendOnEnter}
      />
      {isBusy ? (
        <button type="button" className="report-ask__send" aria-label="עצירה" onClick={onStop}>
          <Square size={16} fill="currentColor" aria-hidden="true" />
        </button>
      ) : (
        <button type="submit" className="report-ask__send" aria-label="שליחה" disabled={!canSend}>
          <ArrowUp size={20} strokeWidth={2} aria-hidden="true" />
        </button>
      )}
    </form>
  )
}

type MapNotesProps = { version: ReportVersion; before: ReportVersion | null | undefined; mapsOf: ReadonlyMap<PageParts, MapCoverage[]> }
/** Written by the system and not by Claude, who is never told how many events there are. */
function MapNotes({ version, before, mapsOf }: MapNotesProps) {
  const mapsBefore = before ? mapsOf.get(before.parts) : undefined
  return newMapNotes(mapsOf.get(version.parts) ?? [], mapsBefore ?? []).map((note) => (
    <p key={note} className="report-chat__map-note">
      <MapPinOff size={18} strokeWidth={1.75} aria-hidden="true" />
      <span>{note}</span>
    </p>
  ))
}

type ReportChatProps = {
  messages: BuilderMessage[]
  versions: ListedVersion<ReportVersion>[]
  mapsOf: ReadonlyMap<PageParts, MapCoverage[]>
  progress: ComposeProgress | null
  isSwitching: boolean
  shown: ReportVersion | null
  onAsk: (text: string) => void
  onStop: () => void
  onOpenVersion: (version: ReportVersion) => void
  onStartOver: () => void
  /** On a computer the chat can be folded away, to leave the whole width to the report. */
  isFolded: boolean
  onFold: () => void
  onUnfold: () => void
}

export function ReportChat({ messages, versions, mapsOf, progress, isSwitching, shown, onAsk, onStop, onOpenVersion, onStartOver, isFolded, onFold, onUnfold }: ReportChatProps) {
  const chatRef = useRef<HTMLElement>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const wasFolded = useRef(isFolded)
  const isBusy = progress !== null

  useEffect(() => {
    const log = logRef.current
    if (log && messages.length > 0) log.scrollTop = log.scrollHeight
  }, [messages, progress])
  // What a map lacks is known after the answer. Somebody who scrolled up to read stays where they are.
  useEffect(() => {
    const log = logRef.current
    if (log && log.scrollHeight - log.scrollTop - log.clientHeight < NEAR_THE_END) log.scrollTop = log.scrollHeight
  }, [mapsOf])
  // The button that was pressed is gone, so the keyboard goes on from what took its place.
  useEffect(() => {
    if (wasFolded.current === isFolded) return
    wasFolded.current = isFolded
    chatRef.current?.querySelector<HTMLElement>(isFolded ? '.report-chat__rail button' : 'textarea')?.focus()
  }, [isFolded])

  return (
    <section ref={chatRef} className="report-chat" aria-label="שיחה על הדוח" data-folded={isFolded}>
      <div className="report-chat__rail">
        <IconButton label="פתיחת השיחה" variant="ghost" onClick={onUnfold}>
          <MessageSquare size={20} strokeWidth={1.75} aria-hidden="true" />
        </IconButton>
        {isBusy ? <Working /> : null}
      </div>
      <header className="report-chat__head">
        <h1 className="t-section">דוחות וסטטיסטיקות</h1>
        {messages.length > 0 ? (
          <Button variant="ghost" icon={<Plus size={20} strokeWidth={1.75} aria-hidden="true" />} onClick={onStartOver}>
            דוח חדש
          </Button>
        ) : null}
        <span className="report-chat__fold">
          <IconButton label="הסתרת השיחה" variant="ghost" onClick={onFold}>
            <PanelRightClose size={20} strokeWidth={1.75} aria-hidden="true" />
          </IconButton>
        </span>
      </header>
      <div className="report-chat__log" ref={logRef} role="log">
        {messages.length === 0 ? <FirstIdeas onAsk={onAsk} /> : null}
        {messages.map(({ id, from, text, version }) =>
          from === 'manager' ? (
            <p key={id} className="report-chat__ask">
              {text}
            </p>
          ) : (
            <div key={id} className="report-chat__answer">
              <p>{text}</p>
              {version ? <MapNotes version={version} before={versions[versionNumber(versions, version.report) - 1]?.before} mapsOf={mapsOf} /> : null}
              {version ? (
                <VersionCard
                  version={version}
                  number={versionNumber(versions, version.report)}
                  isShown={version.report === shown?.report}
                  isBusy={isBusy || isSwitching}
                  onOpen={() => onOpenVersion(version)}
                />
              ) : null}
            </div>
          ),
        )}
        {progress ? (
          <div className="report-chat__answer" aria-live="off">
            {progress.reply ? <p>{progress.reply}</p> : null}
            <p className="report-chat__stage">
              <Working />
              {progress.stage}
            </p>
          </div>
        ) : null}
      </div>
      <div className="report-chat__foot">
        {shown && !isBusy ? (
          <div className="report-chat__ideas">
            {NEXT_IDEAS.map((idea) => (
              <button key={idea} type="button" className="chip" disabled={isSwitching} onClick={() => onAsk(idea)}>
                {idea}
              </button>
            ))}
          </div>
        ) : null}
        <AskBox hasReport={shown !== null} isBusy={isBusy} isWaiting={isSwitching} onAsk={onAsk} onStop={onStop} />
      </div>
    </section>
  )
}
