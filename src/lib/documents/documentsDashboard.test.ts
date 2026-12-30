import { describe, expect, it } from 'vitest'
import {
  documentInsertRow,
  overdueCount,
  requestTotals,
  signedCount,
  signingRequestErrors,
  type RequestSummary,
  type SigningRequestDraft,
} from './documentsDashboard'

const DUE_DATE = '2026-12-15'
const NOW = new Date('2026-12-20T12:00:00+02:00')

const SIGNED_ON_TIME = { signed_at: '2026-12-10T09:30:00Z', due_date: DUE_DATE }
const SIGNED_LATE = { signed_at: '2026-12-18T09:30:00Z', due_date: DUE_DATE }
const UNSIGNED_PAST_DUE = { signed_at: null, due_date: DUE_DATE }
const UNSIGNED_DUE_TODAY = { signed_at: null, due_date: '2026-12-20' }
const UNSIGNED_DUE_LATER = { signed_at: null, due_date: '2026-12-31' }
const UNSIGNED_NO_DUE_DATE = { signed_at: null, due_date: null }

const MIXED_ROWS = [
  SIGNED_ON_TIME,
  SIGNED_LATE,
  UNSIGNED_PAST_DUE,
  UNSIGNED_PAST_DUE,
  UNSIGNED_PAST_DUE,
  UNSIGNED_DUE_TODAY,
  UNSIGNED_DUE_LATER,
  UNSIGNED_NO_DUE_DATE,
]

describe('signedCount', () => {
  it('counts every signed row, on time or late, and no unsigned one', () => {
    expect(signedCount(MIXED_ROWS)).toBe(2)
  })

  it('is zero when nobody is asked', () => {
    expect(signedCount([])).toBe(0)
  })
})

describe('overdueCount', () => {
  it('counts only the unsigned rows whose due date has passed', () => {
    expect(overdueCount(MIXED_ROWS, NOW)).toBe(3)
  })

  it('does not count an unsigned row that is not yet due, or has no due date', () => {
    const notYetDue = [UNSIGNED_DUE_TODAY, UNSIGNED_DUE_LATER, UNSIGNED_NO_DUE_DATE]

    expect(overdueCount(notYetDue, NOW)).toBe(0)
  })

  it('does not count a member who signed after the due date', () => {
    expect(overdueCount([SIGNED_LATE], NOW)).toBe(0)
  })

  it('counts from midnight in Israel, while UTC is still on the due date', () => {
    const justAfterDueDay = new Date('2026-12-16T00:30:00+02:00')

    expect(overdueCount([UNSIGNED_PAST_DUE], justAfterDueDay)).toBe(1)
  })
})

describe('documentInsertRow', () => {
  const DOCUMENT_ID = '6f1c2a4e-9b7d-4c3a-8e21-0d5f7a9b1c2e'

  // The form keeps both fields, so switching the kind can leave typed text behind.
  const FILLED_FORM = {
    documentId: DOCUMENT_ID,
    name: 'נוהל בטיחות',
    bodyText: 'קראתי ואני מאשר',
    isMandatory: true,
    dueDate: DUE_DATE,
    audienceKind: 'chosen' as const,
  }

  const SHARED_COLUMNS = {
    id: DOCUMENT_ID,
    name: 'נוהל בטיחות',
    is_mandatory: true,
    due_date: DUE_DATE,
    audience_kind: 'chosen',
    // The database publishes only after the file and the audience are in place.
    is_published: false,
  }

  it('saves a message with its typed text and no PDF path', () => {
    expect(documentInsertRow({ ...FILLED_FORM, kind: 'message' })).toEqual({
      ...SHARED_COLUMNS,
      kind: 'message',
      body_text: 'קראתי ואני מאשר',
      storage_path: null,
    })
  })

  it('saves a document with its PDF path and no message text', () => {
    expect(documentInsertRow({ ...FILLED_FORM, kind: 'document' })).toEqual({
      ...SHARED_COLUMNS,
      kind: 'document',
      body_text: null,
      storage_path: `${DOCUMENT_ID}.pdf`,
    })
  })

  it('builds no row until a kind is chosen', () => {
    expect(documentInsertRow({ ...FILLED_FORM, kind: null })).toBeNull()
  })

  it('saves an empty due date field as no due date', () => {
    const row = documentInsertRow({ ...FILLED_FORM, kind: 'message', dueDate: '' })

    expect(row?.due_date).toBeNull()
  })
})

describe('signingRequestErrors', () => {
  // Late evening in UTC, already 20 December in Israel.
  const JUST_AFTER_MIDNIGHT = new Date('2026-12-19T22:30:00Z')

  const VALID_MESSAGE: SigningRequestDraft = {
    name: 'נוהל בטיחות',
    kind: 'message',
    bodyText: 'קראתי ואני מאשר',
    isMandatory: true,
    dueDate: '',
    audienceKind: 'everyone',
    file: null,
    chosenUserIds: [],
  }

  const errorsFor = (change: Partial<SigningRequestDraft>) =>
    signingRequestErrors({ ...VALID_MESSAGE, ...change }, JUST_AFTER_MIDNIGHT)

  it('accepts a complete request with no due date', () => {
    expect(errorsFor({})).toEqual({})
  })

  it.each(['', '   '])('rejects the name %j', (name) => {
    expect(Object.keys(errorsFor({ name }))).toEqual(['name'])
  })

  it('rejects a request with no kind', () => {
    expect(Object.keys(errorsFor({ kind: null }))).toEqual(['kind'])
  })

  it('rejects a message with no text', () => {
    expect(Object.keys(errorsFor({ bodyText: '  ' }))).toEqual(['bodyText'])
  })

  it('rejects a document with no file', () => {
    expect(Object.keys(errorsFor({ kind: 'document' }))).toEqual(['file'])
  })

  it('rejects a due date that has passed in Israel, though UTC is still on that day', () => {
    expect(Object.keys(errorsFor({ dueDate: '2026-12-19' }))).toEqual(['dueDate'])
  })

  it.each(['2026-12-20', '2026-12-21'])('accepts the due date %s', (dueDate) => {
    expect(errorsFor({ dueDate })).toEqual({})
  })
})

describe('requestTotals', () => {
  const PUBLISHED: RequestSummary = {
    document_id: 'published',
    name: 'נוהל בטיחות',
    kind: 'message',
    is_mandatory: true,
    is_published: true,
    due_date: DUE_DATE,
    audience_size: 10,
    signed_count: 4,
    overdue_count: 6,
  }
  const DRAFT: RequestSummary = { ...PUBLISHED, document_id: 'draft', is_published: false }

  it('leaves a draft out of every tile', () => {
    expect(requestTotals([PUBLISHED, DRAFT])).toEqual({
      requests: 1,
      signed: 4,
      unsigned: 6,
      overdue: 6,
    })
  })
})
