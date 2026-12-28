import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { SOURCE_LABELS } from '../../../../supabase/functions/_shared/reportCatalog'
import { formatNumber } from '../../../lib/format'
import { skippedFilters } from '../../../lib/reportBuilder/pageData'
import type { ReportNumbers } from '../../../lib/reportBuilder/reportApi'
import { useMediaQuery } from '../../../lib/useMediaQuery'
import { useToast } from '../../ui/Toast'
import { ReportChat } from './ReportChat'
import { ReportRecordsDialog } from './ReportRecordsDialog'
import { ReportToolbar } from './ReportToolbar'
import { useReportBuilder } from './useReportBuilder'
import './ReportBuilder.css'

const MAX_STRANGE_NUMBERS = 5
/** One side at a time, as in ReportBuilder.css. */
const NARROW_WINDOW = '(max-width: 820px)'

function basisText({ basis, queries }: ReportNumbers): string {
  const counts = basis.map(({ source, count }) => `${formatNumber(count)} ${SOURCE_LABELS[source]}`)
  const notes = skippedFilters(queries).map((note) => `${note}. `)
  const counted = counts.length > 0 ? `מבוסס על ${counts.join(', ')}. ` : ''
  return `${counted}${notes.join('')}לחיצה על מספר מציגה מה מאחוריו.`
}

type ReportBuilderProps = {
  /** What stands on the results side until there is a report. */
  children: ReactNode
  onOpenEvent: (eventId: string) => void
}

/** The managers' reports screen: a chat with Claude beside the report it builds. */
export function ReportBuilder({ children, onOpenEvent }: ReportBuilderProps) {
  const { show: showToast } = useToast()
  const [phoneView, setPhoneView] = useState<'chat' | 'results'>('chat')
  const [isChatFolded, setIsChatFolded] = useState(false)
  const onProblem = (message: string) => showToast(message, 'alert')
  const isChatOverReport = useMediaQuery(NARROW_WINDOW) && phoneView === 'chat'
  const builder = useReportBuilder(onProblem, isChatOverReport)
  const { version, progress, records } = builder
  const isBusy = progress !== null
  const isFirstReport = isBusy && !version
  // An answer without a new report is only in the chat: a question, or why the request failed.
  const lastMessage = builder.messages.at(-1)
  useEffect(() => {
    if (lastMessage?.from === 'claude' && !lastMessage.version) setIsChatFolded(false)
  }, [lastMessage])

  return (
    <div className="report-builder" data-view={phoneView}>
      <div className="report-builder__tabs" role="group" aria-label="תצוגה">
        <button type="button" aria-pressed={phoneView === 'chat'} onClick={() => setPhoneView('chat')}>
          שיחה
        </button>
        <button type="button" aria-pressed={phoneView === 'results'} onClick={() => setPhoneView('results')}>
          {version ? 'הדוח' : 'דוחות קבועים'}
        </button>
      </div>
      <ReportChat
        messages={builder.messages}
        progress={progress}
        isSwitching={builder.isSwitching}
        shown={version}
        onAsk={(text) => void builder.ask(text)}
        onStop={builder.stop}
        onOpenVersion={(chosen) => {
          builder.goTo(chosen)
          setPhoneView('results')
        }}
        onStartOver={() => {
          builder.startOver()
          setPhoneView('chat')
        }}
        isFolded={isChatFolded}
        onFold={() => setIsChatFolded(true)}
        onUnfold={() => setIsChatFolded(false)}
      />
      <section className="report-stage" aria-label="תוצאות" aria-busy={isBusy}>
        {version ? (
          <ReportToolbar
            version={version}
            canUndo={builder.canUndo}
            isBusy={isBusy || builder.isSwitching}
            onUndo={builder.undo}
            onRemoveFilter={(index) => {
              if (builder.removeFilter(index) !== 'by-claude') return
              // Claude's words and its progress are in the chat, which may be folded or, on a phone, not in sight.
              setPhoneView('chat')
              setIsChatFolded(false)
            }}
            onProblem={onProblem}
          />
        ) : null}
        <div className="report-stage__body">
          <div className="report-stage__pages" ref={builder.pagesRef} />
          {isFirstReport ? (
            <div className="report-stage__skeleton" aria-hidden="true">
              {Array.from({ length: 8 }, (_, place) => (
                <i key={place} />
              ))}
            </div>
          ) : null}
          {!version && !isBusy ? <div className="report-stage__home">{children}</div> : null}
        </div>
        {version && version.strangeNumbers.length > 0 ? (
          <p className="report-stage__strange" role="status">
            שימו לב: {version.strangeNumbers.slice(0, MAX_STRANGE_NUMBERS).join(', ')} נכתבו בדוח ולא הגיעו מהנתונים של המערכת.
          </p>
        ) : null}
        {version ? <p className="report-stage__basis">{basisText(version.numbers)}</p> : null}
      </section>
      {records ? (
        <ReportRecordsDialog
          request={records}
          onClose={builder.closeRecords}
          onOpenEvent={(eventId) => {
            builder.closeRecords()
            onOpenEvent(eventId)
          }}
        />
      ) : null}
    </div>
  )
}
