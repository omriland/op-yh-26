import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  FOREIGN_EVENT_EDIT_BODY,
  FOREIGN_EVENT_EDIT_LEAD_FALLBACK,
  foreignEventEditLeadName,
  foreignEventEditTitle,
  isForeignShiftLeadEvent,
  shiftLeadIdForForeignEdit,
} from './foreignEventEdit'

describe('isForeignShiftLeadEvent', () => {
  it('is true only when another lead created the event', () => {
    expect(isForeignShiftLeadEvent({ viewerId: 'me', shiftLeadId: 'them' })).toBe(true)
    expect(isForeignShiftLeadEvent({ viewerId: 'me', shiftLeadId: 'me' })).toBe(false)
  })

  it('is false when either id is missing', () => {
    expect(isForeignShiftLeadEvent({ viewerId: 'me', shiftLeadId: null })).toBe(false)
    expect(isForeignShiftLeadEvent({ viewerId: undefined, shiftLeadId: 'them' })).toBe(false)
    expect(isForeignShiftLeadEvent({ viewerId: '  ', shiftLeadId: 'them' })).toBe(false)
  })
})

describe('shiftLeadIdForForeignEdit', () => {
  it('keeps a new event with its creator after they pick another main אחמ״ש', () => {
    const anchor = shiftLeadIdForForeignEdit({
      viewerId: 'creator',
      savedShiftLeadId: null,
    })
    expect(anchor).toBe('creator')
    expect(
      isForeignShiftLeadEvent({ viewerId: 'creator', shiftLeadId: anchor }),
    ).toBe(false)
    expect(
      isForeignShiftLeadEvent({ viewerId: 'creator', shiftLeadId: 'moshe' }),
    ).toBe(true)
  })

  it('keeps an event the viewer already owns, even when the draft main changed', () => {
    const anchor = shiftLeadIdForForeignEdit({
      viewerId: 'creator',
      savedShiftLeadId: 'creator',
    })
    expect(
      isForeignShiftLeadEvent({ viewerId: 'creator', shiftLeadId: anchor }),
    ).toBe(false)
  })

  it('still prompts when the saved main is someone else', () => {
    const anchor = shiftLeadIdForForeignEdit({
      viewerId: 'creator',
      savedShiftLeadId: 'moshe',
    })
    expect(anchor).toBe('moshe')
    expect(
      isForeignShiftLeadEvent({ viewerId: 'creator', shiftLeadId: anchor }),
    ).toBe(true)
  })

  it('the event form asks about that saved main, not the one just picked', () => {
    const src = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), '../pages/EventFormPage.tsx'),
      'utf8',
    )
    expect(src).toContain('shiftLeadIdForForeignEdit')
    expect(src).not.toMatch(/isForeignShiftLeadEvent\(\{[^}]*shiftLeadId: current\.shift_lead_id/)
    expect(src).not.toMatch(/isForeignShiftLeadEvent\(\{[^}]*shiftLeadId: draft\?\.shift_lead_id/)
  })

  it('ignores a blank saved id and a blank viewer', () => {
    expect(
      shiftLeadIdForForeignEdit({ viewerId: '  creator  ', savedShiftLeadId: '   ' }),
    ).toBe('creator')
    expect(shiftLeadIdForForeignEdit({ viewerId: '', savedShiftLeadId: '' })).toBe('')
  })
})

describe('foreignEventEdit copy', () => {
  it('uses the lead name in the exact confirm title', () => {
    expect(foreignEventEditTitle('דנה כהן')).toBe(
      'האם אתה בטוח שברצונך לערוך אירוע שהוזן על ידי דנה כהן?',
    )
    expect(FOREIGN_EVENT_EDIT_BODY).toBe('כל שינוי שתבצע יתועד ויישמר במערכת')
  })

  it('falls back from empty name to callsign, then a generic lead', () => {
    expect(foreignEventEditLeadName({ full_name: '  ', callsign: 'A12' })).toBe('A12')
    expect(foreignEventEditLeadName({ full_name: '', callsign: '' })).toBe(
      FOREIGN_EVENT_EDIT_LEAD_FALLBACK,
    )
  })
})
