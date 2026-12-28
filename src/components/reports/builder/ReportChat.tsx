import { useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { ArrowUp, BarChart3, Plus, Square, Table2 } from 'lucide-react'
import { MAX_REQUEST_CHARS } from '../../../../supabase/functions/_shared/reportCompose'
import type { ComposeProgress } from '../../../lib/reportBuilder/composeReport'
import { REPORT_KIND_LABELS } from '../../../lib/reportBuilder/report'
import type { Report } from '../../../lib/reportBuilder/report'
import { Button } from '../../ui/Button'
import type { BuilderMessage, ReportVersion } from './useReportBuilder'

const FIRST_IDEAS = [
  { kind: 'flexible', text: 'סיכום החודש להנהלה' },
  { kind: 'flexible', text: 'משמרות ואירועים לפי אחמ״ש, החודש' },
  { kind: 'flexible', text: 'באילו ימים ושעות יש הכי הרבה אירועים?' },
  { kind: 'table', text: 'טבלה של מתנדבים: אירועים, משמרות וק״מ ב-30 הימים האחרונים' },
] as const
const NEXT_IDEAS = ['עצב כמו מצגת', 'השווה לחודש הקודם', 'זה עמוס מדי, תפשט']

function KindIcon({ kind }: { kind: Report['data']['kind'] }) {
  const Icon = kind === 'table' ? Table2 : BarChart3
  return <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
}

type VersionCardProps = { version: ReportVersion; number: number; isShown: boolean; isBusy: boolean; onOpen: () => void }
function VersionCard({ version, number, isShown, isBusy, onOpen }: VersionCardProps) {
  const { kind, title } = version.report.data
  return (
    <button type="button" className="report-version" aria-pressed={isShown} disabled={isBusy} onClick={onOpen}>
      <KindIcon kind={kind} />
      <span>
        <span className="t-body-strong">{title}</span>
        <span className="t-caption">
          {REPORT_KIND_LABELS[kind]}, גרסה {number}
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

type ReportChatProps = {
  messages: BuilderMessage[]
  progress: ComposeProgress | null
  isSwitching: boolean
  shown: ReportVersion | null
  onAsk: (text: string) => void
  onStop: () => void
  onOpenVersion: (version: ReportVersion) => void
  onStartOver: () => void
}

export function ReportChat({ messages, progress, isSwitching, shown, onAsk, onStop, onOpenVersion, onStartOver }: ReportChatProps) {
  const logRef = useRef<HTMLDivElement>(null)
  const isBusy = progress !== null
  const versions = messages.flatMap(({ version }) => version ?? [])

  useEffect(() => {
    const log = logRef.current
    if (log && messages.length > 0) log.scrollTop = log.scrollHeight
  }, [messages, progress])

  return (
    <section className="report-chat" aria-label="שיחה על הדוח">
      <header className="report-chat__head">
        <h1 className="t-section">דוחות וסטטיסטיקות</h1>
        {messages.length > 0 ? (
          <Button variant="ghost" icon={<Plus size={20} strokeWidth={1.75} aria-hidden="true" />} onClick={onStartOver}>
            דוח חדש
          </Button>
        ) : null}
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
              {version ? (
                <VersionCard
                  version={version}
                  number={versions.indexOf(version) + 1}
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
              <i />
              <i />
              <i />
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
