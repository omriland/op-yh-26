import { describe, expect, it, vi } from 'vitest'

vi.mock('./supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }))

import {
  checkboxLabels,
  isNoteEdited,
  toggleLabelId,
  toSaveNoteArgs,
  validateNoteBody,
  type PersonalFileLabel,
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

function label(
  partial: Pick<PersonalFileLabel, 'id' | 'sort_order' | 'active'> & { name_he?: string },
): PersonalFileLabel {
  return {
    key: partial.id,
    name_he: partial.name_he ?? partial.id,
    ...partial,
  }
}

describe('checkboxLabels', () => {
  const appearance = label({ id: 'appearance', name_he: 'הופעה', sort_order: 10, active: true })
  const safety = label({ id: 'safety', name_he: 'בטיחות', sort_order: 30, active: true })
  const other = label({ id: 'other', name_he: 'אחרים', sort_order: 80, active: true })
  const retired = label({ id: 'discipline', name_he: 'משמעת', sort_order: 1010, active: false })
  const hidden = label({ id: 'commendation', name_he: 'ציון לשבח', sort_order: 1030, active: false })

  it('shows active labels as checkboxes in sort order, whatever order they arrived in', () => {
    expect(checkboxLabels([other, appearance, safety], []).map((item) => item.name_he)).toEqual([
      'הופעה',
      'בטיחות',
      'אחרים',
    ])
  })

  it('keeps a retired label that is already on the note, after the active ones', () => {
    expect(
      checkboxLabels([retired, other, hidden, appearance], ['discipline']).map((item) => item.name_he),
    ).toEqual(['הופעה', 'אחרים', 'משמעת'])
  })

  it('hides a retired label that is not on the note', () => {
    expect(checkboxLabels([retired, hidden, appearance], []).map((item) => item.id)).toEqual([
      'appearance',
    ])
  })

  it('does not change the list it was given', () => {
    const labels = [other, appearance]
    checkboxLabels(labels, [])
    expect(labels.map((item) => item.id)).toEqual(['other', 'appearance'])
  })

  it('breaks a sort-order tie by key so the order stays stable', () => {
    const second = label({ id: 'b-key', sort_order: 10, active: true })
    const first = label({ id: 'a-key', sort_order: 10, active: true })
    expect(checkboxLabels([second, first], []).map((item) => item.id)).toEqual(['a-key', 'b-key'])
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
