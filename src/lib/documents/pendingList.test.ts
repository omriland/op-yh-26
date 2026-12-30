import { describe, expect, it } from 'vitest'
import { shouldBlockForDocuments, type PendingDocument } from './pendingDocuments'
import { keepKnownPending, withoutDismissed } from './pendingList'

function pendingItem(id: string): PendingDocument {
  return {
    id,
    name: id,
    kind: 'message',
    storage_path: null,
    body_text: 'טקסט',
    due_date: null,
  }
}

const FIRST = pendingItem('first')
const SECOND = pendingItem('second')

describe('keepKnownPending', () => {
  it('keeps holding the member when the check after a signature fails', () => {
    expect(shouldBlockForDocuments(keepKnownPending([SECOND], null))).toBe(true)
  })

  it('takes the new list when the check succeeds', () => {
    expect(keepKnownPending([FIRST, SECOND], [])).toEqual([])
  })

  it('stays unknown when nothing was ever loaded', () => {
    expect(keepKnownPending(null, null)).toBeNull()
  })
})

describe('withoutDismissed', () => {
  it('moves on to the next item once one was signed', () => {
    expect(withoutDismissed([FIRST, SECOND], ['first'])).toEqual([SECOND])
  })

  it('leaves nothing to block on once every item was dismissed', () => {
    expect(withoutDismissed([FIRST, SECOND], ['first', 'second'])).toEqual([])
  })

  it('stays unknown when the list is unknown', () => {
    expect(withoutDismissed(null, ['first'])).toBeNull()
  })
})
