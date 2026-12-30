import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { SOURCE_LABELS } from '../../../../supabase/functions/_shared/reportCatalog'
import { formatNumber } from '../../../lib/format'
import { skippedFilters } from '../../../lib/reportBuilder/pageData'
import type { ReportNumbers } from '../../../lib/reportBuilder/reportApi'
import type { Sharing } from '../../../lib/reportBuilder/savedReports'
import { useMediaQuery } from '../../../lib/useMediaQuery'
import { AlertDialog } from '../../ui/AlertDialog'
import { Button } from '../../ui/Button'
import { useToast } from '../../ui/Toast'
import { copyReportLink } from './saved/copyReportLink'
import { ReportShareDialog } from './saved/ReportShareDialog'
import { SavedReports } from './saved/SavedReports'
import { ReportChat } from './ReportChat'
import { ReportPhotoDialog } from './ReportPhotoDialog'
import { ReportRecordsDialog } from './ReportRecordsDialog'
import { ReportToolbar } from './ReportToolbar'
import { Working } from './Working'
import { useReportBuilder } from './useReportBuilder'
import './ReportBuilder.css'

const MAX_STRANGE_NUMBERS = 5
/** One side at a time, as in ReportBuilder.css. */
const NARROW_WINDOW = '(max-width: 820px)'

const CLICK_HINT = 'לחיצה על מספר מציגה מה מאחוריו.'
function basisText({ basis, queries }: ReportNumbers): string {
  const counts = basis.map(({ source, count }) => `${formatNumber(count)} ${SOURCE_LABELS[source]}`)
  const notes = skippedFilters(queries).map((note) => `${note}. `)
  const counted = counts.length > 0 ? `מבוסס על ${counts.join(', ')}. ` : ''
  return `${counted}${notes.join('')}`.trim()
}

const SWITCHING = 'מעדכן את הדוח'
/** Over the report while it changes. The chat says the same to screen readers. */
function ReportWorking({ stage }: { stage: string }) {
  return (
    <div className="report-stage__working" aria-hidden="true">
      <p>
        <Working />
        {stage}
      </p>
    </div>
  )
}

type ReportBuilderProps = {
  myId: string
  /** What stands on the results side until there is a report. */
  children: ReactNode
  onOpenEvent: (eventId: string) => void
}

/** The managers' reports screen: a chat with Claude beside the report it builds. */
export function ReportBuilder({ myId, children, onOpenEvent }: ReportBuilderProps) {
  const { show: showToast } = useToast()
  const [phoneView, setPhoneView] = useState<'chat' | 'results'>('chat')
  const [isChatFolded, setIsChatFolded] = useState(false)
  const [isSharing, setIsSharing] = useState(false)
  const [isLeavingUnsaved, setIsLeavingUnsaved] = useState(false)
  const onProblem = useCallback((message: string) => showToast(message, 'alert'), [showToast])
  const isChatOverReport = useMediaQuery(NARROW_WINDOW) && phoneView === 'chat'
  const builder = useReportBuilder({ myId, isReportCovered: isChatOverReport, onProblem, onNotice: showToast })
  const { version, progress, records } = builder
  const isPhotoOpen = records !== null && 'chosen' in records && records.source === 'media'
  function openEvent(eventId: string) {
    builder.closeRecords()
    onOpenEvent(eventId)
  }
  const isBusy = progress !== null
  const isChanging = isBusy || builder.isSwitching
  const isFirstReport = isBusy && !version
  // An answer without a new report is only in the chat: a question, or why the request failed.
  const lastMessage = builder.messages.at(-1)
  useEffect(() => {
    if (lastMessage?.from === 'claude' && !lastMessage.version) setIsChatFolded(false)
  }, [lastMessage])

  function startOver() {
    setIsLeavingUnsaved(false)
    builder.startOver()
    setPhoneView('chat')
  }
  async function share(sharing: Sharing) {
    if (!(await builder.save(sharing))) return
    setIsSharing(false)
    const isShared = sharing.withAll || sharing.managerIds.length > 0
    showToast(isShared ? 'הדוח נשמר ושותף.' : 'הדוח נשמר, ורק אתם רואים אותו.')
  }
  async function save() {
    if (await builder.save()) showToast('הדוח נשמר ב„הדוחות שלי”.')
  }
  async function copy() {
    if (await builder.copy()) showToast('נוצר עותק שלך ב„הדוחות שלי”. הדוח המקורי לא השתנה.')
  }

  return (
    <div className="report-builder" data-view={phoneView}>
      <div className="report-builder__tabs" role="group" aria-label="תצוגה">
        <button type="button" aria-pressed={phoneView === 'chat'} onClick={() => setPhoneView('chat')}>
          שיחה
        </button>
        <button type="button" aria-pressed={phoneView === 'results'} onClick={() => setPhoneView('results')}>
          {version ? 'הדוח' : 'כל הדוחות'}
        </button>
      </div>
      <ReportChat
        messages={builder.messages}
        versions={builder.versions}
        mapsOf={builder.mapsOf}
        progress={progress}
        isSwitching={builder.isSwitching}
        shown={version}
        onAsk={(text) => void builder.ask(text)}
        onStop={builder.stop}
        onOpenVersion={(chosen) => {
          builder.goTo(chosen)
          setPhoneView('results')
        }}
        onStartOver={() => (builder.isUnsaved ? setIsLeavingUnsaved(true) : startOver())}
        isFolded={isChatFolded}
        onFold={() => setIsChatFolded(true)}
        onUnfold={() => setIsChatFolded(false)}
      />
      <section className="report-stage" aria-label="תוצאות" aria-busy={isChanging}>
        {version ? (
          <ReportToolbar
            version={version}
            versions={builder.versions}
            basis={basisText(version.numbers)}
            savedAs={builder.savedAs}
            isUnsaved={builder.isUnsaved}
            isSaving={builder.isSaving}
            onOpenVersion={builder.goTo}
            onRename={builder.rename}
            onSave={() => void save()}
            onShare={() => setIsSharing(true)}
            onCopy={() => void copy()}
            onCopyLink={() => {
              if (builder.savedAs) void copyReportLink(builder.savedAs.id, showToast, onProblem)
            }}
            canUndo={builder.canUndo}
            isBusy={isChanging}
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
          {version && isChanging ? <ReportWorking stage={progress?.stage ?? SWITCHING} /> : null}
          {isFirstReport ? (
            <div className="report-stage__skeleton" aria-hidden="true">
              {Array.from({ length: 8 }, (_, place) => (
                <i key={place} />
              ))}
            </div>
          ) : null}
          {!version && !isBusy ? (
            <div className="report-stage__home">
              <SavedReports
                myId={myId}
                onOpen={(id) => {
                  setPhoneView('results')
                  void builder.openSaved(id)
                }}
                onProblem={onProblem}
              />
              {children}
            </div>
          ) : null}
        </div>
        {version && version.strangeNumbers.length > 0 ? (
          <p className="report-stage__strange" role="status">
            שימו לב: {version.strangeNumbers.slice(0, MAX_STRANGE_NUMBERS).join(', ')} נכתבו בדוח ולא הגיעו מהנתונים של המערכת.
          </p>
        ) : null}
        {version ? <p className="report-stage__basis">{`${basisText(version.numbers)} ${CLICK_HINT}`.trim()}</p> : null}
      </section>
      {isSharing ? (
        <ReportShareDialog
          myId={myId}
          savedAs={builder.savedAs}
          isSaving={builder.isSaving}
          onShare={(sharing) => void share(sharing)}
          onNotice={showToast}
          onProblem={onProblem}
          onClose={() => setIsSharing(false)}
        />
      ) : null}
      <AlertDialog
        open={isLeavingUnsaved}
        status="warning"
        title="הדוח לא נשמר"
        onClose={() => setIsLeavingUnsaved(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setIsLeavingUnsaved(false)}>
              חזרה לדוח
            </Button>
            <Button variant="destructive" onClick={startOver}>
              להמשיך בלי לשמור
            </Button>
          </>
        }
      >
        <p>אם תתחילו דוח חדש עכשיו, השינויים שלא נשמרו יימחקו.</p>
      </AlertDialog>
      {isPhotoOpen ? <ReportPhotoDialog opened={records} onClose={builder.closeRecords} onOpenEvent={openEvent} /> : null}
      {records && !isPhotoOpen ? <ReportRecordsDialog request={records} onClose={builder.closeRecords} onOpenEvent={openEvent} /> : null}
    </div>
  )
}
