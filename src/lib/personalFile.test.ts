import { describe, expect, it, vi } from 'vitest'

vi.mock('./supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }))

import {
  isNoteEdited,
  toggleLabelId,
  toSaveNoteArgs,
  validateNoteBody,
  type PersonalFileNote,
} from './personalFile'

describe('toggleLabelId', () => {
  it('adds a missing id', () => {
    expect(toggleLabelId(['a'], 'b')).toEqual(['a', 'b'])
  })

  it('removes a present id', () => {
    expect(toggleLabelId(['a', 'b'], 'a')).toEqual(['b'])
  })

  it('never produces duplicates when toggled twice', () => {
    const once = toggleLabelId([], 'x')
    expect(toggleLabelId(once, 'x')).toEqual([])
  })

  it('does not change the input list', () => {
    const ids = ['a']
    toggleLabelId(ids, 'b')
    expect(ids).toEqual(['a'])
  })
})

describe('isNoteEdited', () => {
  const baseNote = { updated_at: null } as unknown as PersonalFileNote

  it('is false when updated_at is not set', () => {
    expect(isNoteEdited(baseNote)).toBe(false)
  })

  it('is true when updated_at is set', () => {
    expect(isNoteEdited({ ...baseNote, updated_at: '2026-12-01T10:00:00Z' })).toBe(true)
  })
})

describe('validateNoteBody', () => {
  it('rejects blank and whitespace-only bodies', () => {
    expect(validateNoteBody('')).toEqual(expect.stringMatching(/\S/))
    expect(validateNoteBody('   \n ')).toEqual(expect.stringMatching(/\S/))
  })

  it('rejects a body over 5000 characters', () => {
    expect(validateNoteBody('x'.repeat(5001))).toEqual(expect.stringMatching(/\S/))
  })

  it('gives a different message for blank and too long', () => {
    expect(validateNoteBody('')).not.toEqual(validateNoteBody('x'.repeat(5001)))
  })

  it('counts code points of the trimmed body, like the server', () => {
    expect(validateNoteBody(`  ${'😀'.repeat(2600)}  `)).toBeNull()
    expect(validateNoteBody(`  ${'x'.repeat(5000)}  `)).toBeNull()
  })

  it('accepts exactly 5000 characters', () => {
    expect(validateNoteBody('x'.repeat(5000))).toBeNull()
  })

  it('accepts a normal body', () => {
    expect(validateNoteBody('הערה')).toBeNull()
  })
})

describe('toSaveNoteArgs', () => {
  it('maps a new-note draft to the exact RPC argument names with a null note id', () => {
    expect(
      toSaveNoteArgs({ noteId: null, subjectId: 's-1', body: 'a **b**', labelIds: ['l-1'] }),
    ).toEqual({
      p_note_id: null,
      p_subject_id: 's-1',
      p_body: 'a **b**',
      p_label_ids: ['l-1'],
    })
  })

  it('keeps the note id when editing', () => {
    expect(
      toSaveNoteArgs({ noteId: 'n-1', subjectId: 's-1', body: 'x', labelIds: [] }).p_note_id,
    ).toBe('n-1')
  })
})
