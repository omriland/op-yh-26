import { useEffect, useId, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import {
  Bug,
  Check,
  ChevronsLeftRight,
  ChevronsRightLeft,
  ClipboardList,
  Lightbulb,
  MessageSquarePlus,
  Mic,
  Paperclip,
  Pencil,
  Plus,
} from 'lucide-react'
import { BoardCardMenu } from '../components/feedback/BoardCardMenu'
import { TreatedSmsDialog } from '../components/feedback/TreatedSmsDialog'
import { AlertDialog } from '../components/ui/AlertDialog'
import { Avatar } from '../components/ui/Avatar'
import { Button, IconButton } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { EmptyState } from '../components/ui/EmptyState'
import { FilterChips } from '../components/ui/FilterChips'
import { SelectField } from '../components/ui/SelectField'
import { Skeleton } from '../components/ui/Skeleton'
import { StampChip } from '../components/ui/StampChip'
import { TextAreaField } from '../components/ui/TextAreaField'
import { TextField } from '../components/ui/TextField'
import { useToast } from '../components/ui/Toast'
import {
  BOARD_COLLAPSIBLE,
  BOARD_COLUMNS,
  BOARD_FINISHED_LIMIT,
  boardAssignChoices,
  boardCardExcerpt,
  boardCardMenu,
  boardColumnLabel,
  boardColumns,
  boardDropIndex,
  boardEdgeIndex,
  boardMenuStatus,
  boardMoveNeedsSmsConfirm,
  isFinishedColumn,
  planBoardMove,
  readCollapsedColumns,
  writeCollapsedColumns,
  type BoardCardMenuKey,
} from '../lib/feedbackBoard'
import { formatDate, formatDateTime, monoClass } from '../lib/format'
import { useCardGlide } from '../lib/useCardGlide'
import { useMediaQuery } from '../lib/useMediaQuery'
import * as userFeedbackApi from '../lib/userFeedback'
import {
  FEEDBACK_ASSIGNEE_ALL,
  FEEDBACK_ASSIGNEE_NONE,
  FEEDBACK_BODY_MAX,
  FEEDBACK_KIND_LABEL,
  FEEDBACK_STATUS_STAMP,
  FEEDBACK_TASK_TITLE_ERROR,
  FEEDBACK_TASK_TITLE_LEN_ERROR,
  FEEDBACK_TASK_TITLE_MAX,
  feedbackAssigneeOptions,
  feedbackRowsNeedingTranscript,
  feedbackTaskError,
  feedbackTreatedToast,
  feedbackTitleError,
  isFeedbackTask,
  type FeedbackAssignee,
  type FeedbackSmsDraft,
  type FeedbackStatus,
  type UserFeedback,
} from '../lib/userFeedback'

/** The data boundary of this page. The dev harness passes a stub; the app uses the real module. */
export type FeedbackBoardApi = Pick<
  typeof userFeedbackApi,
  | 'listUserFeedback'
  | 'transcribeUserFeedback'
  | 'draftFeedbackTreatedSms'
  | 'updateUserFeedbackStatus'
  | 'deleteUserFeedback'
  | 'listFeedbackAssignees'
  | 'setUserFeedbackAssignee'
  | 'createFeedbackTask'
  | 'updateFeedbackTask'
  | 'setUserFeedbackTitle'
  | 'saveFeedbackBoardPositions'
  | 'saveFeedbackBoardNote'
>

/** `id` is null for a new task. */
type TaskDraft = { id: string | null; title: string; body: string; assigneeId: string }

/** A move waiting for the SMS question. */
type PendingFixed = { item: UserFeedback; index: number }

/** The open card menu. `pointer` is where a right click opened it; null for the ⋮ button. */
type OpenMenu = { id: string; pointer: { x: number; y: number } | null }

type DropTarget = { status: FeedbackStatus; index: number }

const HEADING = 'heading'

/** Coming back to the tab refreshes the board, at most this often. */
const REFRESH_GAP_MS = 30_000

/** localStorage can throw (blocked storage, some private windows); the board then folds by default. */
function viewerStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

const STATUS_OPTIONS = BOARD_COLUMNS.map((status) => ({ value: status, label: boardColumnLabel(status) }))

const NOTE_HINT = {
  idle: 'נשמרת לבד. חשופה רק למנהלי מערכת.',
  saving: 'שומר…',
  saved: 'ההערה נשמרה. חשופה רק למנהלי מערכת.',
} as const

const COLUMN_EMPTY: Record<FeedbackStatus, string> = {
  open: 'אין משוב פתוח.',
  in_progress: 'אין כרטיסים בטיפול.',
  fixed: 'עוד לא סומן משוב כטופל.',
  wont_do: 'אין כרטיסים שלא יטופלו.',
}

function cardText(item: UserFeedback): string {
  if (item.title) return item.title
  return boardCardExcerpt(item) || (item.audio_storage_path ? 'הקלטה קולית' : 'משוב')
}

function KindMark({ item }: { item: UserFeedback }) {
  const props = { size: 16, strokeWidth: 1.75, 'aria-hidden': true } as const
  if (isFeedbackTask(item)) {
    return (
      <span className="board-card__kind">
        <ClipboardList {...props} />
        משימה
      </span>
    )
  }
  return (
    <span className="board-card__kind">
      {item.kind === 'suggestion' ? <Lightbulb {...props} /> : <Bug {...props} />}
      {item.kind ? FEEDBACK_KIND_LABEL[item.kind] : 'משוב'}
    </span>
  )
}

export function FeedbackBoardPage({
  api = userFeedbackApi,
  viewerId = null,
}: {
  api?: FeedbackBoardApi
  /** The signed-in manager, for "שיוך אליי". */
  viewerId?: string | null
} = {}) {
  const { show } = useToast()
  const formId = useId()
  const [items, setItems] = useState<UserFeedback[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [assignees, setAssignees] = useState<FeedbackAssignee[]>([])
  const [assigneeFilter, setAssigneeFilter] = useState<string>(FEEDBACK_ASSIGNEE_ALL)
  const [phoneColumn, setPhoneColumn] = useState<FeedbackStatus>('open')
  const [expanded, setExpanded] = useState<ReadonlySet<FeedbackStatus>>(() => new Set())
  const [collapsed, setCollapsed] = useState<ReadonlySet<FeedbackStatus>>(() =>
    readCollapsedColumns(viewerStorage()),
  )
  const [toggledColumn, setToggledColumn] = useState<FeedbackStatus | null>(null)
  // The phone shows one column at a time from the switcher, so nothing folds there.
  const isPhone = useMediaQuery('(max-width: 640px)')
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(() => new Set())
  const [menu, setMenu] = useState<OpenMenu | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [drop, setDrop] = useState<DropTarget | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [noteDraft, setNoteDraft] = useState('')
  const [noteState, setNoteState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [pendingFixed, setPendingFixed] = useState<PendingFixed | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<UserFeedback | null>(null)
  const [transcriptErrors, setTranscriptErrors] = useState<Record<string, string>>({})
  const [draft, setDraft] = useState<TaskDraft | null>(null)
  const [editingTitle, setEditingTitle] = useState<{ id: string; value: string } | null>(null)
  const [draftError, setDraftError] = useState<string | undefined>()
  const [draftSaveError, setDraftSaveError] = useState<string | undefined>()
  const [savingDraft, setSavingDraft] = useState(false)
  const [pendingFocus, setPendingFocus] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const headingRef = useRef<HTMLHeadingElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const boardRef = useRef<HTMLDivElement>(null)
  const busyRef = useRef(new Set<string>())
  /** Counts local changes, so a background refresh that started before one is dropped. */
  const changesRef = useRef(0)
  const transcribedRef = useRef(new Set<string>())
  /** The text being saved for a card's note: blur and close both ask to save the same words. */
  const savingNoteRef = useRef<{ id: string; note: string } | null>(null)
  /** Notes that failed to save, kept so that reopening the card brings the words back. */
  const unsavedNotesRef = useRef(new Map<string, string>())
  /** SMS drafts by card, edits excluded: reopening the question does not write a new one. */
  const smsDraftsRef = useRef(new Map<string, FeedbackSmsDraft>())
  const draftOpen = draft !== null

  useCardGlide(boardRef)

  function setBusy(id: string, busy: boolean) {
    if (busy) busyRef.current.add(id)
    else busyRef.current.delete(id)
    setBusyIds(new Set(busyRef.current))
  }

  useEffect(() => {
    let active = true
    api
      .listFeedbackAssignees()
      .then((rows) => {
        if (active) setAssignees(rows)
      })
      .catch(() => {
        if (active) setAssignees([])
      })
    return () => {
      active = false
    }
  }, [api])

  // The first load shows the skeleton; later ones keep the cards on screen and swap them in place.
  useEffect(() => {
    let active = true
    let lastRefresh = Date.now()

    function transcribe(rows: readonly UserFeedback[]) {
      for (const id of feedbackRowsNeedingTranscript(rows)) {
        if (transcribedRef.current.has(id)) continue
        transcribedRef.current.add(id)
        void api.transcribeUserFeedback(id).then((result) => {
          if (!active) return
          if (result.ok) {
            setItems(
              (current) =>
                current?.map((item) => (item.id === id ? { ...item, transcript: result.transcript } : item)) ?? null,
            )
            return
          }
          setTranscriptErrors((current) => ({ ...current, [id]: result.error }))
        })
      }
    }

    async function load(quiet: boolean) {
      const changes = changesRef.current
      try {
        const rows = await api.listUserFeedback('all')
        if (!active) return
        // A card moved while this was loading: these rows are already out of date.
        if (quiet && (busyRef.current.size > 0 || changesRef.current !== changes)) return
        setItems(rows)
        transcribe(rows)
      } catch {
        if (active && !quiet) setFailed(true)
      }
    }

    function onVisible() {
      if (document.visibilityState !== 'visible' || Date.now() - lastRefresh < REFRESH_GAP_MS) return
      lastRefresh = Date.now()
      void load(true)
    }

    setFailed(false)
    setTranscriptErrors({})
    transcribedRef.current.clear()
    void load(false)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [api, reloadKey])

  // Runs after the Dialog's own effect, which focuses its first control (the X).
  useEffect(() => {
    if (draftOpen) titleRef.current?.focus()
  }, [draftOpen])

  useEffect(() => {
    if (!pendingFocus) return
    const target =
      pendingFocus === HEADING
        ? null
        : document.querySelector<HTMLElement>(`[data-card-open="${CSS.escape(pendingFocus)}"]`)
    // A card in a column hidden on a phone has no layout box; fall back to the heading.
    ;(target && target.offsetParent !== null ? target : headingRef.current)?.focus()
    setPendingFocus(null)
  }, [pendingFocus])

  // The strip and the header button swap places on toggle; keep focus on whichever now shows.
  useEffect(() => {
    if (!toggledColumn) return
    document.querySelector<HTMLElement>(`[data-col-toggle="${toggledColumn}"]`)?.focus()
    setToggledColumn(null)
  }, [toggledColumn])

  function toggleColumn(status: FeedbackStatus) {
    const next = new Set(collapsed)
    if (next.has(status)) next.delete(status)
    else next.add(status)
    setCollapsed(next)
    writeCollapsedColumns(viewerStorage(), next)
    setToggledColumn(status)
  }

  const columns = useMemo(
    () => (items ? boardColumns(items, assigneeFilter) : null),
    [items, assigneeFilter],
  )

  const detail = useMemo(
    () => (detailId ? (items?.find((item) => item.id === detailId) ?? null) : null),
    [items, detailId],
  )

  const assignable = useMemo(() => assignees.filter((person) => person.assignable), [assignees])

  const assigneeChips = useMemo(
    () => [
      { value: FEEDBACK_ASSIGNEE_ALL, label: 'הכול' },
      ...assignable.map((person) => ({ value: person.id, label: person.full_name })),
      { value: FEEDBACK_ASSIGNEE_NONE, label: 'לא משויך' },
    ],
    [assignable],
  )

  function assigneeName(id: string | null): string | null {
    if (!id) return null
    return assignees.find((person) => person.id === id)?.full_name ?? 'משתמש (לא פעיל)'
  }

  function patchItems(patch: (row: UserFeedback) => UserFeedback) {
    changesRef.current += 1
    setItems((current) => current?.map(patch) ?? null)
  }

  /**
   * Puts `item` at `index` of column `status` (index counts the other cards in that
   * column as the viewer sees it). Applied at once; a failed status save puts it back.
   */
  async function move(
    item: UserFeedback,
    status: FeedbackStatus,
    index: number,
    options: { notifyAuthor: boolean; focus: boolean; smsText?: string },
  ) {
    if (!columns || busyRef.current.has(item.id)) return
    const plan = planBoardMove(columns[status], item.id, index, status)
    const statusChanged = status !== item.status
    const previous = items
    const positions = new Map(plan.positions.map((entry) => [entry.id, entry.position]))
    patchItems((row) => {
      const position = positions.get(row.id)
      const next = position === undefined ? row : { ...row, board_position: position }
      return row.id === item.id ? { ...next, status } : next
    })
    if (options.focus) setPendingFocus(item.id)
    setBusy(item.id, true)

    if (statusChanged) {
      const texted = Boolean(item.sms_sent_at)
      const result = await api.updateUserFeedbackStatus(item.id, status, {
        notifyAuthor: options.notifyAuthor && !isFeedbackTask(item) && !texted,
        smsText: options.smsText,
      })
      if (!result.ok) {
        setBusy(item.id, false)
        changesRef.current += 1
        setItems(previous)
        show(result.error, 'alert')
        return
      }
      if (result.smsSentAt) {
        const sentAt = result.smsSentAt
        const inferred = result.smsSentInferred === true
        patchItems((row) =>
          row.id === item.id ? { ...row, sms_sent_at: sentAt, sms_sent_inferred: inferred } : row,
        )
      }
      const moved = `הכרטיס סומן כ${boardColumnLabel(status)}.`
      const asked = status === 'fixed' && options.notifyAuthor && !isFeedbackTask(item) && !texted
      const sms = asked ? feedbackTreatedToast(result.sms) : null
      if (sms?.tone === 'alert') show(sms.message, 'alert')
      else if (status === 'fixed' && (texted || result.sms === 'already_sent'))
        show(`${moved} השולח כבר קיבל SMS על המשוב הזה, ולא נשלח שוב.`, 'done')
      else show(asked && result.sms === 'sent' ? `${moved} נשלח SMS לשולח.` : moved, 'done')
    }

    const saved = await api.saveFeedbackBoardPositions(plan.positions)
    setBusy(item.id, false)
    if (!saved.ok) {
      show(statusChanged ? `הסטטוס נשמר. ${saved.error}` : saved.error, 'alert')
      return
    }
    if (!statusChanged) setAnnouncement(`הכרטיס הוזז. מקום ${index + 1} בעמודה ${boardColumnLabel(status)}.`)
  }

  function requestMove(item: UserFeedback, status: FeedbackStatus, index: number, focus: boolean) {
    if (boardMoveNeedsSmsConfirm(item, status)) {
      setPendingFixed({ item, index })
      return
    }
    void move(item, status, index, { notifyAuthor: true, focus })
  }

  /** Inline title edit on the card: tasks keep a required title, feedback may clear it. */
  async function saveCardTitle(item: UserFeedback, raw: string) {
    setEditingTitle(null)
    if (busyRef.current.has(item.id)) return
    const title = raw.trim()
    if (isFeedbackTask(item)) {
      if (!title) {
        show(FEEDBACK_TASK_TITLE_ERROR, 'alert')
        return
      }
    } else {
      const error = feedbackTitleError(title)
      if (error) {
        show(error, 'alert')
        return
      }
    }
    setBusy(item.id, true)
    const result = isFeedbackTask(item)
      ? await api.updateFeedbackTask(item.id, { title, body: item.body ?? '' })
      : await api.setUserFeedbackTitle(item.id, title || null)
    setBusy(item.id, false)
    if (!result.ok) {
      show(result.error, 'alert')
      return
    }
    patchItems((row) =>
      row.id === item.id ? { ...row, title: isFeedbackTask(item) ? title : title || null } : row,
    )
    show('הכותרת עודכנה.', 'done')
  }

  /** Shown at once; a failed save puts the previous assignee back. */
  async function assign(item: UserFeedback, assigneeId: string | null) {
    if (busyRef.current.has(item.id) || assigneeId === item.assignee_id) return
    const setAssignee = (id: string | null) =>
      patchItems((row) => (row.id === item.id ? { ...row, assignee_id: id } : row))
    setAssignee(assigneeId)
    setBusy(item.id, true)
    const result = await api.setUserFeedbackAssignee(item.id, assigneeId)
    setBusy(item.id, false)
    if (!result.ok) {
      setAssignee(item.assignee_id)
      show(result.error, 'alert')
      return
    }
    show(assigneeId ? `הכרטיס שויך ל${assigneeName(assigneeId)}.` : 'השיוך בוטל.', 'done')
  }

  async function remove(item: UserFeedback) {
    if (busyRef.current.has(item.id)) return
    setBusy(item.id, true)
    const result = await api.deleteUserFeedback({
      id: item.id,
      audioStoragePath: item.audio_storage_path,
      attachmentPaths: item.attachments.map((file) => file.path),
    })
    setBusy(item.id, false)
    setConfirmDelete(null)
    if (!result.ok) {
      show(result.error, 'alert')
      return
    }
    setDetailId(null)
    changesRef.current += 1
    setItems((current) => current?.filter((row) => row.id !== item.id) ?? null)
    show(isFeedbackTask(item) ? 'המשימה נמחקה.' : 'המשוב נמחק.', 'done')
    setPendingFocus(HEADING)
  }

  function openDetail(item: UserFeedback) {
    setNoteDraft(unsavedNotesRef.current.get(item.id) ?? item.board_note ?? '')
    setNoteState('idle')
    setDetailId(item.id)
  }

  function closeDetail() {
    void saveNote()
    setDetailId(null)
    if (detailId) setPendingFocus(detailId)
  }

  /** Saves the internal note when its field or the card closes. Nothing to press. */
  async function saveNote() {
    if (!detail) return
    const id = detail.id
    const note = noteDraft.trim()
    const inFlight = savingNoteRef.current
    if (inFlight ? inFlight.id === id && inFlight.note === note : note === (detail.board_note ?? '')) return
    const attempt = { id, note }
    savingNoteRef.current = attempt
    setNoteState('saving')
    const result = await api.saveFeedbackBoardNote(id, note)
    const newest = savingNoteRef.current === attempt
    if (newest) savingNoteRef.current = null
    if (!result.ok) {
      unsavedNotesRef.current.set(id, note)
      if (newest) setNoteState('idle')
      show(result.error, 'alert')
      return
    }
    unsavedNotesRef.current.delete(id)
    if (newest) setNoteState('saved')
    patchItems((row) => (row.id === id ? { ...row, board_note: note || null } : row))
  }

  /** The SMS text for a card. A voice note that has no transcript yet is transcribed first. */
  async function loadSmsDraft(item: UserFeedback): Promise<FeedbackSmsDraft> {
    const known = smsDraftsRef.current.get(item.id)
    if (known) return known
    if (item.audio_storage_path && !item.transcript) await api.transcribeUserFeedback(item.id)
    const draft = await api.draftFeedbackTreatedSms(item)
    // The plain wording stands in for a failure, so the next time asks again.
    if (draft.hasPhone && draft.source === 'ai') smsDraftsRef.current.set(item.id, draft)
    return draft
  }

  function openDraft(item?: UserFeedback) {
    setDraftError(undefined)
    setDraftSaveError(undefined)
    setDraft(
      item
        ? { id: item.id, title: item.title ?? '', body: item.body ?? '', assigneeId: FEEDBACK_ASSIGNEE_NONE }
        : { id: null, title: '', body: '', assigneeId: FEEDBACK_ASSIGNEE_NONE },
    )
  }

  function closeDraft() {
    if (savingDraft) return
    setDraft(null)
  }

  async function submitDraft() {
    if (!draft || savingDraft) return
    const error = feedbackTaskError(draft)
    if (error) {
      setDraftError(error)
      titleRef.current?.focus()
      return
    }
    setDraftSaveError(undefined)
    setSavingDraft(true)
    const result = draft.id
      ? await api.updateFeedbackTask(draft.id, { title: draft.title, body: draft.body })
      : await api.createFeedbackTask({
          title: draft.title,
          body: draft.body,
          assigneeId: draft.assigneeId === FEEDBACK_ASSIGNEE_NONE ? null : draft.assigneeId,
        })
    setSavingDraft(false)
    if (!result.ok) {
      setDraftSaveError(result.error)
      titleRef.current?.focus()
      return
    }
    const editedId = draft.id
    setDraft(null)
    if (editedId) {
      show('המשימה עודכנה.', 'done')
      patchItems((row) =>
        row.id === editedId ? { ...row, title: draft.title.trim(), body: draft.body.trim() || null } : row,
      )
      return
    }
    show('המשימה נוספה לעמודה פתוח.', 'done')
    setAssigneeFilter(FEEDBACK_ASSIGNEE_ALL)
    setPhoneColumn('open')
    setReloadKey((key) => key + 1)
  }

  // ---- Drag and drop (pointer). The card menu is the keyboard and touch path. ----

  function onDragStart(event: DragEvent<HTMLLIElement>, item: UserFeedback) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', item.id)
    setMenu(null)
    setDragId(item.id)
  }

  function onDragOver(event: DragEvent<HTMLOListElement>, status: FeedbackStatus) {
    if (!dragId) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    const cards = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-card-id]')].filter(
      (node) => node.dataset.cardId !== dragId,
    )
    const index = boardDropIndex(
      cards.map((node) => node.getBoundingClientRect()),
      event.clientY,
    )
    if (drop?.status !== status || drop.index !== index) setDrop({ status, index })
  }

  function onDragLeave(event: DragEvent<HTMLOListElement>) {
    const next = event.relatedTarget as Node | null
    if (next && event.currentTarget.contains(next)) return
    setDrop(null)
  }

  function onDrop(event: DragEvent<HTMLElement>, status: FeedbackStatus) {
    event.preventDefault()
    const item = items?.find((row) => row.id === dragId)
    const index = drop?.status === status ? drop.index : 0
    setDragId(null)
    setDrop(null)
    if (!item) return
    const column = columns?.[status] ?? []
    if (item.status === status && column.findIndex((row) => row.id === item.id) === index) return
    requestMove(item, status, index, false)
  }

  function onDragEnd() {
    setDragId(null)
    setDrop(null)
  }

  function onMenuSelect(item: UserFeedback, column: UserFeedback[], key: Exclude<BoardCardMenuKey, 'assign'>) {
    const status = boardMenuStatus(key)
    if (status) {
      requestMove(item, status, 0, true)
      return
    }
    if (key === 'top' || key === 'bottom') {
      requestMove(item, item.status, boardEdgeIndex(column, key), true)
      return
    }
    if (key === 'assign_me') {
      if (viewerId) void assign(item, viewerId)
      return
    }
    setConfirmDelete(item)
  }

  function renderCard(item: UserFeedback, column: UserFeedback[]) {
    const busy = busyIds.has(item.id)
    const owner = assigneeName(item.assignee_id)
    const files = item.attachments.length
    const editing = editingTitle?.id === item.id
    return (
      <li
        key={item.id}
        data-card-id={item.id}
        className={['board-card', dragId === item.id ? 'is-dragging' : ''].filter(Boolean).join(' ')}
        draggable={!busy && !editing}
        aria-busy={busy}
        onDragStart={(event) => onDragStart(event, item)}
        onDragEnd={onDragEnd}
        onContextMenu={(event) => {
          // The title field keeps the browser's own menu (paste, spelling).
          if (busy || editing) return
          event.preventDefault()
          setMenu({ id: item.id, pointer: { x: event.clientX, y: event.clientY } })
        }}
      >
        {/* Title first in the DOM so Tab reaches it before its own menu; CSS draws the top row above it. */}
        {editing ? (
          <input
            className="board-card__title-input"
            aria-label="עריכת הכותרת"
            value={editingTitle.value}
            maxLength={FEEDBACK_TASK_TITLE_MAX}
            autoFocus
            onChange={(event) => setEditingTitle({ id: item.id, value: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void saveCardTitle(item, editingTitle.value)
              } else if (event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                setEditingTitle(null)
              }
            }}
            onBlur={() => void saveCardTitle(item, editingTitle.value)}
          />
        ) : (
          <button
            type="button"
            className="board-card__open"
            data-card-open={item.id}
            onClick={() => openDetail(item)}
          >
            {cardText(item)}
          </button>
        )}
        <div className="board-card__top">
          <KindMark item={item} />
          <div className="board-card__actions">
            {busy ? null : (
              <IconButton
                className="board-card__edit"
                label={`עריכת הכותרת: ${cardText(item).slice(0, 40)}`}
                onClick={(event) => {
                  event.stopPropagation()
                  setMenu(null)
                  setEditingTitle({ id: item.id, value: item.title ?? '' })
                }}
              >
                <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />
              </IconButton>
            )}
            <BoardCardMenu
              open={menu?.id === item.id}
              pointer={menu?.pointer ?? null}
              onOpenChange={(open) => setMenu(open ? { id: item.id, pointer: null } : null)}
              label={`פעולות לכרטיס: ${cardText(item).slice(0, 40)}`}
              entries={boardCardMenu(item, column, viewerId, assignees)}
              assignChoices={boardAssignChoices(item, assignees)}
              onSelect={(key) => onMenuSelect(item, column, key)}
              onAssign={(assigneeId) => void assign(item, assigneeId)}
            />
            </div>
          </div>
        <div className="board-card__meta t-caption">
          <span className="board-card__who">
            {isFeedbackTask(item) ? 'משימה פנימית' : (item.author_name ?? 'משתמש')}
          </span>
          <time className="board-card__when" dateTime={item.created_at} title={formatDateTime(item.created_at)}>
            {formatDate(item.created_at)}
          </time>
          <span className="board-card__marks">
            {item.sms_sent_at && !item.sms_sent_inferred ? (
              <span className="board-card__mark board-card__mark--sms" title={`נשלח SMS ב־${formatDateTime(item.sms_sent_at)}`}>
                <Check size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>SMS</span>
                <span className="visually-hidden">נשלח לשולח</span>
              </span>
            ) : null}
            {item.audio_storage_path ? (
              <span className="board-card__mark" title="הקלטה קולית">
                <Mic size={16} strokeWidth={1.75} aria-hidden="true" />
                <span className="visually-hidden">הקלטה קולית</span>
              </span>
            ) : null}
            {files > 0 ? (
              <span className="board-card__mark" title={`${files} קבצים מצורפים`}>
                <Paperclip size={16} strokeWidth={1.75} aria-hidden="true" />
                <span className="mono">{files}</span>
                <span className="visually-hidden">קבצים מצורפים</span>
              </span>
            ) : null}
            {owner ? (
              <span className="board-card__owner" title={`אחראי: ${owner}`}>
                <Avatar name={owner} size="sm" />
                <span className="visually-hidden">אחראי: {owner}</span>
              </span>
            ) : null}
          </span>
        </div>
        {busy ? (
          <p className="visually-hidden" role="status">
            שומר…
          </p>
        ) : null}
      </li>
    )
  }

  function renderStrip(status: FeedbackStatus) {
    const count = columns?.[status].length ?? 0
    const label = boardColumnLabel(status)
    const dropping = drop?.status === status
    return (
      <section
        key={status}
        className={['board-col', 'board-col--folded', dropping ? 'is-drop-target' : ''].filter(Boolean).join(' ')}
        aria-label={label}
        data-active={phoneColumn === status}
        onDragOver={(event) => {
          if (!dragId) return
          event.preventDefault()
          event.dataTransfer.dropEffect = 'move'
          if (!dropping) setDrop({ status, index: 0 })
        }}
        onDragLeave={(event) => {
          const next = event.relatedTarget as Node | null
          if (!next || !event.currentTarget.contains(next)) setDrop(null)
        }}
        onDrop={(event) => onDrop(event, status)}
      >
        <button
          type="button"
          className="board-strip"
          data-col-toggle={status}
          aria-expanded={false}
          aria-label={`הרחבת העמודה ${label}, ${count} כרטיסים`}
          title={`הרחבת העמודה ${label}`}
          onClick={() => toggleColumn(status)}
        >
          <span className="board-strip__count mono" aria-hidden="true">
            {count}
          </span>
          <span className="board-strip__title" aria-hidden="true">
            {label}
          </span>
          <ChevronsLeftRight size={20} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </section>
    )
  }

  function renderColumn(status: FeedbackStatus) {
    if (!isPhone && collapsed.has(status)) return renderStrip(status)
    const column = columns?.[status] ?? []
    const limited = isFinishedColumn(status) && !expanded.has(status)
    const shown = limited ? column.slice(0, BOARD_FINISHED_LIMIT) : column
    const hidden = column.length - shown.length
    const headingId = `board-col-${status}`
    const dropping = drop?.status === status
    const others = shown.filter((row) => row.id !== dragId)
    const lineBefore = dropping ? (others[drop.index]?.id ?? null) : undefined
    return (
      <section
        key={status}
        className={['board-col', dropping ? 'is-drop-target' : ''].filter(Boolean).join(' ')}
        aria-labelledby={headingId}
        data-active={phoneColumn === status}
      >
        <header className="board-col__head">
          <span className={`board-col__dot board-col__dot--${FEEDBACK_STATUS_STAMP[status].tone}`} aria-hidden="true" />
          <h2 className="t-label" id={headingId}>
            {boardColumnLabel(status)}
          </h2>
          <span className="board-col__count mono">
            {column.length}
            <span className="visually-hidden"> כרטיסים</span>
          </span>
          {BOARD_COLLAPSIBLE.includes(status) && !isPhone ? (
            <IconButton
              className="board-col__fold"
              data-col-toggle={status}
              aria-expanded={true}
              label={`כיווץ העמודה ${boardColumnLabel(status)}`}
              onClick={() => toggleColumn(status)}
            >
              <ChevronsRightLeft size={20} strokeWidth={1.75} aria-hidden="true" />
            </IconButton>
          ) : null}
        </header>
        <ol
          className="board-col__list"
          aria-labelledby={headingId}
          onDragOver={(event) => onDragOver(event, status)}
          onDragLeave={onDragLeave}
          onDrop={(event) => onDrop(event, status)}
        >
          {shown.length === 0 ? (
            <li className="board-col__empty t-caption">
              {dragId ? 'שחררו כאן כדי להעביר לעמודה הזו.' : COLUMN_EMPTY[status]}
            </li>
          ) : null}
          {shown.map((item) => (
            <FragmentWithLine key={item.id} line={lineBefore === item.id}>
              {renderCard(item, column)}
            </FragmentWithLine>
          ))}
          {dropping && lineBefore === null && shown.length > 0 ? (
            <li className="board-col__line" aria-hidden="true" />
          ) : null}
        </ol>
        {hidden > 0 ? (
          <Button
            variant="ghost"
            onClick={() => setExpanded((current) => new Set([...current, status]))}
          >
            הצגת עוד {hidden}
          </Button>
        ) : null}
      </section>
    )
  }

  const total = items?.length ?? 0
  const filtered = assigneeFilter !== FEEDBACK_ASSIGNEE_ALL

  return (
    <div className="stack-4 board-page">
      <div className="page-head">
        <h1 className="t-title" ref={headingRef} tabIndex={-1}>
          משוב
        </h1>
        <Button onClick={() => openDraft()} icon={<Plus size={20} strokeWidth={1.75} aria-hidden="true" />}>
          משימה חדשה
        </Button>
      </div>

      {/* Filters and the phone column switcher only once there is something to filter. */}
      {total > 0 ? (
        <div className="board-toolbar">
          <FilterChips label="סינון לפי אחראי" options={assigneeChips} value={assigneeFilter} onChange={setAssigneeFilter} />
          {columns ? (
            <div className="board-switch">
              <FilterChips
                label="עמודה"
                options={BOARD_COLUMNS.map((status) => ({
                  value: status,
                  label: `${boardColumnLabel(status)} (${columns[status].length})`,
                }))}
                value={phoneColumn}
                onChange={setPhoneColumn}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>

      {items === null && !failed ? (
        <div className="board" aria-busy="true" aria-label="טוען את לוח המשוב">
          {BOARD_COLUMNS.map((status) => (
            <section key={status} className="board-col" data-active={phoneColumn === status}>
              <header className="board-col__head">
                <span className="t-label">{boardColumnLabel(status)}</span>
              </header>
              <div className="board-col__list">
                <Skeleton height={112} />
                <Skeleton height={88} />
              </div>
            </section>
          ))}
        </div>
      ) : null}

      {failed ? (
        <EmptyState
          icon={<MessageSquarePlus size={40} strokeWidth={1.75} aria-hidden="true" />}
          title="טעינת המשוב נכשלה. בדקו את החיבור ונסו שוב."
          action={
            <Button variant="secondary" onClick={() => setReloadKey((key) => key + 1)}>
              רענון
            </Button>
          }
        />
      ) : null}

      {columns && !failed && total === 0 ? (
        <EmptyState
          icon={<MessageSquarePlus size={40} strokeWidth={1.75} aria-hidden="true" />}
          title="עדיין לא התקבל משוב."
          caption="משוב שמתנדבים שולחים מהאפליקציה יופיע כאן בעמודה פתוח."
        />
      ) : null}

      {columns && !failed && total > 0 ? (
        <>
          {filtered && BOARD_COLUMNS.every((status) => columns[status].length === 0) ? (
            <div className="board-filter-empty">
              <p className="t-body">אין כרטיסים שתואמים לסינון.</p>
              <Button variant="secondary" onClick={() => setAssigneeFilter(FEEDBACK_ASSIGNEE_ALL)}>
                ניקוי סינון
              </Button>
            </div>
          ) : null}
          <div ref={boardRef} className={['board', dragId ? 'is-dragging' : ''].filter(Boolean).join(' ')}>
            {BOARD_COLUMNS.map(renderColumn)}
          </div>
        </>
      ) : null}

      <Dialog
        open={detail !== null}
        title={detail ? (detail.title ?? (detail.kind ? FEEDBACK_KIND_LABEL[detail.kind] : 'משוב')) : ''}
        form
        onClose={closeDetail}
        footer={
          detail ? (
            <>
              <Button
                variant="ghost"
                className="board-detail__delete"
                aria-disabled={busyIds.has(detail.id)}
                onClick={() => {
                  if (!busyIds.has(detail.id)) setConfirmDelete(detail)
                }}
              >
                מחיקה
              </Button>
              {isFeedbackTask(detail) ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    const item = detail
                    setDetailId(null)
                    openDraft(item)
                  }}
                >
                  עריכת המשימה
                </Button>
              ) : null}
              {detail.status !== 'fixed' ? (
                <Button
                  aria-disabled={busyIds.has(detail.id)}
                  onClick={() => requestMove(detail, 'fixed', 0, false)}
                >
                  סימון כטופל
                </Button>
              ) : null}
            </>
          ) : null
        }
      >
        {detail ? (
          <div className="stack-6 board-detail">
            <div className="board-detail__head">
              <StampChip {...FEEDBACK_STATUS_STAMP[detail.status]} />
              <p className="t-caption text-muted">
                {isFeedbackTask(detail) ? (
                  <>נפתחה ע״י {detail.author_name ?? 'משתמש'}</>
                ) : (
                  <>
                    {detail.author_name ?? 'משתמש'}
                    {detail.author_callsign ? (
                      <>
                        {' '}
                        · או״ק{' '}
                        <span className={monoClass(detail.author_callsign)}>{detail.author_callsign}</span>
                      </>
                    ) : null}
                  </>
                )}
                {' · '}
                {formatDateTime(detail.created_at)}
                {detail.page_path ? (
                  <>
                    {' · '}
                    <span dir="ltr">{detail.page_path}</span>
                  </>
                ) : null}
              </p>
            </div>

            {!isFeedbackTask(detail) && detail.sms_sent_at ? (
              <p className="t-caption text-secondary board-detail__sms">
                {detail.sms_sent_inferred
                  ? 'סומן כטופל לפני שהמערכת תיעדה הודעות SMS, ולכן נחשב כאילו השולח כבר עודכן. לא יישלח SMS נוסף.'
                  : `השולח קיבל SMS שהמשוב טופל ב־${formatDateTime(detail.sms_sent_at)}. לא יישלח SMS נוסף.`}
              </p>
            ) : null}
            {detail.body ? <p className="t-body board-detail__body">{detail.body}</p> : null}
            {detail.signed_url ? (
              <audio className="feedback-record__audio" controls src={detail.signed_url} />
            ) : null}
            {detail.audio_storage_path ? (
              <div className="stack-2">
                <p className="t-label text-secondary">תמלול</p>
                {detail.transcript ? (
                  <p className="t-body board-detail__body">{detail.transcript}</p>
                ) : (
                  <p className="t-caption text-muted">{transcriptErrors[detail.id] ?? 'מתמלל…'}</p>
                )}
              </div>
            ) : null}
            {detail.attachments.length > 0 ? (
              <ul className="board-detail__files">
                {detail.attachments.map((file) => (
                  <li key={file.path}>
                    {file.kind === 'image' &&
                    file.signed_url &&
                    !file.mime.includes('heic') &&
                    !file.mime.includes('heif') ? (
                      <a href={file.signed_url} target="_blank" rel="noopener noreferrer">
                        <img
                          className="board-detail__thumb"
                          src={file.signed_url}
                          alt={file.name}
                          width={160}
                          height={120}
                        />
                      </a>
                    ) : file.kind === 'video' && file.signed_url ? (
                      <video className="board-detail__video" controls src={file.signed_url} width={320} height={180} />
                    ) : file.signed_url ? (
                      <a className="t-body" href={file.signed_url} target="_blank" rel="noopener noreferrer">
                        <span dir="ltr">{file.name}</span>
                      </a>
                    ) : (
                      <p className="t-caption text-muted" dir="ltr">
                        {file.name}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="board-detail__fields">
              <SelectField
                label="סטטוס"
                value={detail.status}
                options={STATUS_OPTIONS}
                onChange={(event) => {
                  const status = event.target.value as FeedbackStatus
                  if (status !== detail.status) requestMove(detail, status, 0, false)
                }}
              />
              <SelectField
                label="אחראי"
                value={detail.assignee_id ?? FEEDBACK_ASSIGNEE_NONE}
                options={feedbackAssigneeOptions(assignees, detail.assignee_id)}
                onChange={(event) => {
                  const value = event.target.value
                  void assign(detail, value === FEEDBACK_ASSIGNEE_NONE ? null : value)
                }}
              />
            </div>

            <div className="stack-2">
              <TextAreaField
                label="הערה פנימית"
                hint={NOTE_HINT[noteState]}
                rows={3}
                maxLength={FEEDBACK_BODY_MAX}
                value={noteDraft}
                onChange={(event) => {
                  setNoteState('idle')
                  setNoteDraft(event.target.value)
                }}
                onBlur={() => void saveNote()}
              />
            </div>
          </div>
        ) : null}
      </Dialog>

      {pendingFixed ? (
        <TreatedSmsDialog
          key={pendingFixed.item.id}
          authorName={pendingFixed.item.author_name}
          loadDraft={() => loadSmsDraft(pendingFixed.item)}
          onCancel={() => setPendingFixed(null)}
          onConfirm={(smsText) => {
            const { item, index } = pendingFixed
            setPendingFixed(null)
            void move(item, 'fixed', index, {
              notifyAuthor: smsText !== null,
              smsText: smsText ?? undefined,
              focus: detailId === null,
            })
          }}
        />
      ) : null}

      <AlertDialog
        open={Boolean(confirmDelete)}
        status="danger"
        title={confirmDelete && isFeedbackTask(confirmDelete) ? 'למחוק את המשימה?' : 'למחוק את המשוב?'}
        busy={Boolean(confirmDelete && busyIds.has(confirmDelete.id))}
        onClose={() => setConfirmDelete(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(null)}>
              ביטול
            </Button>
            <Button
              variant="destructive"
              loading={Boolean(confirmDelete && busyIds.has(confirmDelete.id))}
              loadingLabel="מוחק…"
              onClick={() => confirmDelete && void remove(confirmDelete)}
            >
              מחיקה
            </Button>
          </>
        }
      >
        <p className="t-body">הפעולה אינה ניתנת לביטול.</p>
      </AlertDialog>

      <Dialog
        open={draftOpen}
        title={draft?.id ? 'עריכת משימה' : 'משימה חדשה'}
        form
        onClose={closeDraft}
        footer={
          <>
            <Button type="button" variant="secondary" disabled={savingDraft} onClick={closeDraft}>
              ביטול
            </Button>
            <Button type="submit" form={formId} loading={savingDraft} loadingLabel={draft?.id ? 'שומר…' : 'מוסיף…'}>
              {draft?.id ? 'שמירת משימה' : 'הוספת משימה'}
            </Button>
          </>
        }
      >
        {draft ? (
          <form
            id={formId}
            className="stack-6"
            noValidate
            onSubmit={(event) => {
              event.preventDefault()
              void submitDraft()
            }}
          >
            <TextField
              label="כותרת"
              required
              inputRef={titleRef}
              value={draft.title}
              hint={`${draft.title.length} מתוך ${FEEDBACK_TASK_TITLE_MAX} תווים`}
              error={
                draftError ??
                (draft.title.trim().length > FEEDBACK_TASK_TITLE_MAX ? FEEDBACK_TASK_TITLE_LEN_ERROR : undefined)
              }
              onChange={(event) => {
                setDraftError(undefined)
                setDraftSaveError(undefined)
                setDraft({ ...draft, title: event.target.value })
              }}
            />
            <TextAreaField
              label="פירוט"
              rows={4}
              maxLength={FEEDBACK_BODY_MAX}
              value={draft.body}
              onChange={(event) => setDraft({ ...draft, body: event.target.value })}
            />
            {draft.id ? null : (
              <SelectField
                label="אחראי"
                value={draft.assigneeId}
                options={feedbackAssigneeOptions(assignees, null)}
                onChange={(event) => setDraft({ ...draft, assigneeId: event.target.value })}
              />
            )}
            {draftSaveError ? (
              <p className="field__hint field__hint--error" role="alert">
                {draftSaveError}
              </p>
            ) : null}
          </form>
        ) : null}
      </Dialog>
    </div>
  )
}

function FragmentWithLine({ line, children }: { line: boolean; children: ReactNode }) {
  return (
    <>
      {line ? <li className="board-col__line" aria-hidden="true" /> : null}
      {children}
    </>
  )
}
