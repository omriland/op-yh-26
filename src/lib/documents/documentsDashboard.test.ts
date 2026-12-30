import { describe, expect, it } from 'vitest'
import { documentInsertRow, overdueCount, signedCount } from './documentsDashboard'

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
