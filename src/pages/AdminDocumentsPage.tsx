import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronRight, FileUp, Search, Trash2 } from 'lucide-react'
import { Avatar } from '../components/ui/Avatar'
import { Button, IconButton } from '../components/ui/Button'
import { DateField } from '../components/ui/DateField'
import { EmptyState } from '../components/ui/EmptyState'
import { FilterChips } from '../components/ui/FilterChips'
import { StampChip } from '../components/ui/StampChip'
import { TextAreaField } from '../components/ui/TextAreaField'
import { TextField } from '../components/ui/TextField'
import { Toggle } from '../components/ui/Toggle'
import { useToast } from '../components/ui/Toast'
import { israelToday } from '../lib/availability'
import { fetchAssignableUsers, type AssignableUser } from '../lib/eventForm'
import { formatDate, formatDateTime, formatNumber, monoClass } from '../lib/format'
import {
  DOCUMENT_BODY_MAX,
  DOCUMENT_NAME_MAX,
  audiencePickerOptions,
  loadAllRequestsSummary,
  loadDocumentSignatures,
  overdueCount,
  errorsAfterDraftChange,
  PUBLISH_FAILED,
  publishSigningRequest,
  requestTotals,
  signedCount,
  signingRequestErrors,
  type DocumentSigner,
  type RequestSummary,
  type SigningRequestDraft,
  type SigningRequestErrors,
} from '../lib/documents/documentsDashboard'
import { signatureStampDescriptor } from '../lib/documents/documentStatus'
import type { StampDescriptor } from '../lib/status'
import { useIsDesktop } from '../lib/useMediaQuery'

const EMPTY_SIGNING_REQUEST: SigningRequestDraft = {
  name: '',
  kind: null,
  bodyText: '',
  isMandatory: true,
  dueDate: '',
  audienceKind: 'everyone',
  file: null,
  chosenUserIds: [],
}

export function AdminDocumentsPage() {
  const summary = useSigningReport(loadAllRequestsSummary)
  const [openedId, setOpenedId] = useState<string | null>(null)
  const openedRequest = summary.rows?.find((request) => request.document_id === openedId)

  if (openedRequest) {
    return <SigningRequestSignatures request={openedRequest} onBack={() => setOpenedId(null)} />
  }

  return (
    <div className="stack-4">
      <div className="page-head">
        <div>
          <h1 className="t-title">מסמכים</h1>
          <p className="t-caption text-muted">בקשת חתימה על מסמך PDF או על הודעה.</p>
        </div>
      </div>
      <SigningRequestsOverview summary={summary} onOpen={setOpenedId} />
      <h2 className="t-section">בקשה חדשה</h2>
      <SigningRequestCreateForm onRequestsChanged={summary.reload} />
    </div>
  )
}

/** Keeps the rows already on screen while a reload is running. */
function useSigningReport<Row>(load: () => Promise<Row[]>) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setFailed(false)
    load()
      .then((loaded) => {
        if (active) setRows(loaded)
      })
      .catch((error: unknown) => {
        console.error('[signing dashboard] load failed', error)
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [load, reloadKey])

  return { rows, failed, reload: () => setReloadKey((value) => value + 1) }
}

function SigningReportStatus({ failed, onReload }: { failed: boolean; onReload: () => void }) {
  if (!failed) return <p className="t-caption text-muted">טוען…</p>
  return (
    <div className="stack-3">
      <p className="t-caption text-muted" role="alert">
        טעינת הנתונים נכשלה. בדקו את החיבור ונסו שוב.
      </p>
      <Button variant="secondary" onClick={onReload}>
        רענון
      </Button>
    </div>
  )
}

function SigningRequestsOverview({
  summary,
  onOpen,
}: {
  summary: { rows: RequestSummary[] | null; failed: boolean; reload: () => void }
  onOpen: (documentId: string) => void
}) {
  const { rows, failed, reload } = summary
  if (failed || !rows) return <SigningReportStatus failed={failed} onReload={reload} />
  if (rows.length === 0) {
    return <EmptyState icon={<FileUp size={40} strokeWidth={1.75} />} title="עוד אין בקשות חתימה" />
  }
  const totals = requestTotals(rows)

  return (
    <div className="stack-4">
      <dl className="signing-tiles">
        <SigningTile label="בקשות שפורסמו" value={totals.requests} />
        <SigningTile label="חתימות שהתקבלו" value={totals.signed} />
        <SigningTile label="חתימות חסרות" value={totals.unsigned} />
        <SigningTile label="חתימות באיחור" value={totals.overdue} />
      </dl>
      <SigningRequestRows requests={rows} onOpen={onOpen} />
    </div>
  )
}

function SigningTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="card">
      <dt className="t-caption text-muted">{label}</dt>
      <dd className="t-title mono">{formatNumber(value)}</dd>
    </div>
  )
}

function SigningRequestRows({
  requests,
  onOpen,
}: {
  requests: RequestSummary[]
  onOpen: (documentId: string) => void
}) {
  const isDesktop = useIsDesktop()

  if (!isDesktop) {
    return (
      <ul className="stack-3">
        {requests.map((request) => (
          <li key={request.document_id} className="card stack-2">
            <SigningRequestTitle request={request} onOpen={onOpen} />
            <span className="t-caption text-muted">
              חתמו <span className="mono">{formatNumber(request.signed_count)}</span> מתוך{' '}
              <span className="mono">{formatNumber(request.audience_size)}</span> · באיחור{' '}
              <span className="mono">{formatNumber(request.overdue_count)}</span>
            </span>
            <span className="t-caption text-muted">
              תאריך אחרון: <SigningDueDate dueDate={request.due_date} />
            </span>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th scope="col">בקשה</th>
            <th scope="col">תאריך אחרון</th>
            <th scope="col">נדרשים</th>
            <th scope="col">חתמו</th>
            <th scope="col">באיחור</th>
          </tr>
        </thead>
        <tbody>
          {requests.map((request) => (
            <tr key={request.document_id}>
              <td>
                <SigningRequestTitle request={request} onOpen={onOpen} />
              </td>
              <td>
                <SigningDueDate dueDate={request.due_date} />
              </td>
              <td className="num mono">{formatNumber(request.audience_size)}</td>
              <td className="num mono">{formatNumber(request.signed_count)}</td>
              <td className="num mono">{formatNumber(request.overdue_count)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function SigningDueDate({ dueDate }: { dueDate: string | null }) {
  return dueDate ? <span className="mono">{formatDate(dueDate)}</span> : <>ללא</>
}

function signingRequestKindLabel(request: RequestSummary): string {
  const kind = request.kind === 'message' ? 'הודעה' : 'מסמך'
  return `${kind} · ${request.is_mandatory ? 'חובה' : 'רשות'}`
}

function SigningRequestTitle({
  request,
  onOpen,
}: {
  request: RequestSummary
  onOpen: (documentId: string) => void
}) {
  return (
    <div className="signing-request-title">
      <Button variant="ghost" onClick={() => onOpen(request.document_id)}>
        <bdi>{request.name}</bdi>
      </Button>
      <span className="t-caption text-muted">{signingRequestKindLabel(request)}</span>
      {request.is_published ? null : <StampChip label="טיוטה" tone="draft" />}
    </div>
  )
}

function SigningRequestSignatures({
  request,
  onBack,
}: {
  request: RequestSummary
  onBack: () => void
}) {
  const load = useCallback(
    () => loadDocumentSignatures(request.document_id),
    [request.document_id],
  )
  const { rows, failed, reload } = useSigningReport(load)

  return (
    <div className="stack-4">
      <Button variant="ghost" onClick={onBack} icon={<ChevronRight size={20} strokeWidth={1.75} />}>
        חזרה לכל הבקשות
      </Button>
      <div>
        <h1 className="t-title">
          <bdi>{request.name}</bdi>
        </h1>
        <p className="t-caption text-muted">
          {signingRequestKindLabel(request)} · תאריך אחרון:{' '}
          <SigningDueDate dueDate={request.due_date} />
        </p>
      </div>
      {failed || !rows ? (
        <SigningReportStatus failed={failed} onReload={reload} />
      ) : (
        // A draft asks nobody yet, so nobody is late on it.
        <SigningSignerList
          signers={rows}
          dueDate={request.is_published ? request.due_date : null}
        />
      )}
    </div>
  )
}

const SIGNER_STAMPS: Record<'signed' | 'overdue' | 'pending', StampDescriptor> = {
  signed: { label: 'חתם', tone: 'done' },
  overdue: { label: 'באיחור', tone: 'alert' },
  pending: { label: 'ממתין', tone: 'pending' },
}

function SigningSignerStamp({ signer, dueDate }: { signer: DocumentSigner; dueDate: string | null }) {
  const { state } = signatureStampDescriptor(signer.signed_at, dueDate, new Date())
  return <StampChip {...SIGNER_STAMPS[state]} />
}

function SigningSignedAt({ signedAt }: { signedAt: string | null }) {
  return signedAt ? <span className="mono">{formatDateTime(signedAt)}</span> : <>—</>
}

function SigningSignerList({
  signers,
  dueDate,
}: {
  signers: DocumentSigner[]
  dueDate: string | null
}) {
  const isDesktop = useIsDesktop()
  const datedSigners = signers.map((signer) => ({ ...signer, due_date: dueDate }))

  return (
    <div className="stack-3">
      <p className="t-label text-secondary">
        חתמו <span className="mono">{formatNumber(signedCount(datedSigners))}</span> מתוך{' '}
        <span className="mono">{formatNumber(signers.length)}</span> · באיחור{' '}
        <span className="mono">{formatNumber(overdueCount(datedSigners, new Date()))}</span>
      </p>
      {isDesktop ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">שם</th>
                <th scope="col">או״ק</th>
                <th scope="col">מצב</th>
                <th scope="col">נחתם בתאריך</th>
              </tr>
            </thead>
            <tbody>
              {signers.map((signer) => (
                <tr key={signer.user_id}>
                  <td>{signer.full_name}</td>
                  <td>
                    <span className={monoClass(signer.callsign)}>{signer.callsign}</span>
                  </td>
                  <td>
                    <SigningSignerStamp signer={signer} dueDate={dueDate} />
                  </td>
                  <td>
                    <SigningSignedAt signedAt={signer.signed_at} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="stack-3">
          {signers.map((signer) => (
            <li key={signer.user_id} className="card stack-2">
              <span className="t-body">{signer.full_name}</span>
              <span className="t-caption text-muted">
                או״ק <span className={monoClass(signer.callsign)}>{signer.callsign}</span>
              </span>
              <SigningSignerStamp signer={signer} dueDate={dueDate} />
              <span className="t-caption text-muted">
                נחתם בתאריך: <SigningSignedAt signedAt={signer.signed_at} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function SigningRequestCreateForm({ onRequestsChanged }: { onRequestsChanged: () => void }) {
  const { show } = useToast()
  const [draft, setDraft] = useState(EMPTY_SIGNING_REQUEST)
  const [errors, setErrors] = useState<SigningRequestErrors>({})
  const [saving, setSaving] = useState(false)
  const [dueDateInvalid, setDueDateInvalid] = useState(false)

  function changeDraft(change: Partial<SigningRequestDraft>) {
    setDraft((current) => ({ ...current, ...change }))
    setErrors((current) => errorsAfterDraftChange(current, change))
  }

  async function submitSigningRequest() {
    if (dueDateInvalid) return
    const nextErrors = signingRequestErrors(draft)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return
    setSaving(true)
    const result = await publishSigningRequest(draft)
      .catch((error: unknown) => {
        console.error('[signing request] publish threw', error)
        return { ok: false as const, error: PUBLISH_FAILED }
      })
      .finally(() => setSaving(false))
    if (!result.ok) {
      show(result.error, 'alert')
      // It may have gone live anyway; showing it prevents a duplicate on retry.
      onRequestsChanged()
      return
    }
    setDraft(EMPTY_SIGNING_REQUEST)
    show('הבקשה פורסמה', 'done')
    onRequestsChanged()
  }

  return (
    // Not a <form>: publishing cannot be undone, so Enter in a field must not do it.
    <section className="card stack-4">
      <TextField
        label="שם הבקשה"
        required
        value={draft.name}
        maxLength={DOCUMENT_NAME_MAX}
        error={errors.name}
        onChange={(event) => changeDraft({ name: event.target.value })}
      />
      <SigningRequestContentFields draft={draft} errors={errors} onChange={changeDraft} />
      <Toggle
        label="חתימת חובה"
        checked={draft.isMandatory}
        onChange={(isMandatory) => changeDraft({ isMandatory })}
      />
      <DateField
        label="תאריך אחרון לחתימה"
        value={draft.dueDate}
        onChange={(dueDate) => changeDraft({ dueDate })}
        min={israelToday()}
        error={errors.dueDate}
        invalidMessage="תאריך לא תקין"
        onValidityChange={setDueDateInvalid}
      />
      <SigningAudienceFields draft={draft} error={errors.audience} onChange={changeDraft} />
      <p className="t-caption text-muted">
        אחרי הפרסום אי אפשר לשנות את הבקשה. לכל שינוי יוצרים בקשה חדשה.
      </p>
      <Button
        loading={saving}
        loadingLabel="מפרסם…"
        disabled={dueDateInvalid}
        onClick={() => void submitSigningRequest()}
      >
        פרסום הבקשה
      </Button>
    </section>
  )
}

type SigningDraftChange = (change: Partial<SigningRequestDraft>) => void

function SigningRequestContentFields({
  draft,
  errors,
  onChange,
}: {
  draft: SigningRequestDraft
  errors: SigningRequestErrors
  onChange: SigningDraftChange
}) {
  return (
    <>
      <fieldset className="field">
        <legend className="field__label">סוג הבקשה</legend>
        <FilterChips
          label="סוג הבקשה"
          value={draft.kind ?? ''}
          onChange={(kind) => onChange({ kind: kind || null })}
          options={[
            { value: 'document', label: 'מסמך' },
            { value: 'message', label: 'הודעה' },
          ]}
        />
        {errors.kind ? (
          <p className="field__hint field__hint--error" role="alert">
            {errors.kind}
          </p>
        ) : null}
      </fieldset>
      {draft.kind === 'document' ? (
        <SigningPdfPicker file={draft.file} error={errors.file} onChange={onChange} />
      ) : null}
      {draft.kind === 'message' ? (
        <TextAreaField
          label="נוסח ההודעה"
          required
          rows={6}
          value={draft.bodyText}
          maxLength={DOCUMENT_BODY_MAX}
          error={errors.bodyText}
          onChange={(event) => onChange({ bodyText: event.target.value })}
        />
      ) : null}
    </>
  )
}

function SigningPdfPicker({
  file,
  error,
  onChange,
}: {
  file: File | null
  error?: string
  onChange: SigningDraftChange
}) {
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <fieldset className="field">
      <legend className="field__label">קובץ PDF</legend>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(event) => onChange({ file: event.target.files?.[0] ?? null })}
      />
      <Button
        variant="secondary"
        icon={<FileUp size={20} strokeWidth={1.75} />}
        onClick={() => inputRef.current?.click()}
      >
        {file ? 'החלפת קובץ' : 'בחירת קובץ'}
      </Button>
      {file ? (
        <p className="t-caption text-muted">
          <bdi>{file.name}</bdi>
        </p>
      ) : null}
      {error ? (
        <p className="field__hint field__hint--error" role="alert">
          {error}
        </p>
      ) : null}
    </fieldset>
  )
}

function SigningAudienceFields({
  draft,
  error,
  onChange,
}: {
  draft: SigningRequestDraft
  error?: string
  onChange: SigningDraftChange
}) {
  return (
    <fieldset className="field">
      <legend className="field__label">מי חותם</legend>
      <FilterChips
        label="מי חותם"
        value={draft.audienceKind}
        onChange={(audienceKind) => onChange({ audienceKind })}
        options={[
          { value: 'everyone', label: 'כל המשתמשים הפעילים' },
          { value: 'chosen', label: 'אנשים מסוימים' },
        ]}
      />
      {draft.audienceKind === 'chosen' ? (
        <SigningAudiencePicker
          chosenUserIds={draft.chosenUserIds}
          onChosenChange={(chosenUserIds) => onChange({ chosenUserIds })}
        />
      ) : null}
      {error ? (
        <p className="field__hint field__hint--error" role="alert">
          {error}
        </p>
      ) : null}
    </fieldset>
  )
}

function useSigningRoster() {
  const [roster, setRoster] = useState<AssignableUser[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setFailed(false)
    fetchAssignableUsers()
      .then((people) => {
        if (active) setRoster(people)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [reloadKey])

  return { roster, failed, reload: () => setReloadKey((value) => value + 1) }
}

function SigningAudiencePicker({
  chosenUserIds,
  onChosenChange,
}: {
  chosenUserIds: readonly string[]
  onChosenChange: (chosenUserIds: string[]) => void
}) {
  const { roster, failed, reload } = useSigningRoster()
  const [query, setQuery] = useState('')

  if (failed) {
    return (
      <div className="stack-3">
        <p className="t-caption text-muted">טעינת רשימת האנשים נכשלה. בדקו את החיבור ונסו שוב.</p>
        <Button variant="secondary" onClick={reload}>
          רענון
        </Button>
      </div>
    )
  }
  if (!roster) return <p className="t-caption text-muted">טוען את רשימת האנשים…</p>

  const chosenPeople = roster.filter((person) => chosenUserIds.includes(person.id))

  return (
    <div className="stack-3">
      <SigningAudienceSearch
        options={audiencePickerOptions(roster, chosenUserIds, query)}
        query={query}
        onQueryChange={setQuery}
        onAdd={(userId) => {
          onChosenChange([...chosenUserIds, userId])
          setQuery('')
        }}
      />
      <p className="t-label text-secondary">
        {chosenPeople.length === 0 ? 'טרם נבחרו אנשים' : `${chosenPeople.length} אנשים נבחרו`}
      </p>
      <ul className="stack-3">
        {chosenPeople.map((person) => (
          <li key={person.id} className="assignment-card">
            <div className="assignment-card__head">
              <div className="assignment-card__toggle" style={{ cursor: 'default' }}>
                <SigningPersonIdentity person={person} />
              </div>
              <IconButton
                label="הסרה מהרשימה"
                onClick={() => onChosenChange(chosenUserIds.filter((id) => id !== person.id))}
              >
                <Trash2 size={20} strokeWidth={1.75} />
              </IconButton>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

function SigningAudienceSearch({
  options,
  query,
  onQueryChange,
  onAdd,
}: {
  options: AssignableUser[]
  query: string
  onQueryChange: (query: string) => void
  onAdd: (userId: string) => void
}) {
  return (
    <div className="responder-picker__panel">
      <label className="search-field">
        <Search size={20} strokeWidth={1.75} aria-hidden="true" />
        <span className="visually-hidden">חיפוש אנשים</span>
        <input
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="חיפוש לפי שם או או״ק"
        />
      </label>
      <ul className="responder-picker__list">
        {options.length === 0 ? (
          <li className="responder-picker__empty t-caption text-muted">לא נמצאו אנשים להוספה</li>
        ) : (
          options.map((person) => (
            <li key={person.id}>
              <button
                type="button"
                className="responder-picker__option"
                onClick={() => onAdd(person.id)}
              >
                <SigningPersonIdentity person={person} />
                <span className="responder-picker__add t-caption">הוספה</span>
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  )
}

function SigningPersonIdentity({ person }: { person: AssignableUser }) {
  return (
    <>
      <Avatar name={person.full_name} />
      <span className="responder-picker__meta">
        <span className="t-body-strong">{person.full_name}</span>
        <span className="t-caption text-muted">
          או״ק <span className={monoClass(person.callsign)}>{person.callsign}</span>
        </span>
      </span>
    </>
  )
}
