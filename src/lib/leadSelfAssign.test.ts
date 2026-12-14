import { describe, expect, it } from 'vitest'
import {
  canConfirmLeadSelfAssign,
  defaultNewMainId,
  isOtherLeadInResponderPicker,
  leadSelfAssignMode,
  newMainCandidates,
} from './leadSelfAssign'
import type { SecondaryLead, ShiftLeadCandidate } from './eventShiftLeads'

const secondary = (user_id: string, added_at: string, full_name = user_id): SecondaryLead => ({
  user_id,
  locked: false,
  full_name,
  callsign: user_id,
  added_at,
})

const shiftLead = (id: string, full_name: string): ShiftLeadCandidate => ({
  id,
  full_name,
  callsign: id,
})

describe('leadSelfAssignMode', () => {
  it('is none for a viewer who leads nothing on the event', () => {
    expect(
      leadSelfAssignMode({ viewerId: 'v', mainLeadId: 'm', secondaryLeadIds: ['s'] }),
    ).toBe('none')
  })

  it('is none when the viewer id is missing', () => {
    expect(leadSelfAssignMode({ viewerId: '', mainLeadId: '', secondaryLeadIds: [] })).toBe('none')
  })

  it('is secondary-leaves for a secondary lead, even when other secondaries exist', () => {
    expect(
      leadSelfAssignMode({ viewerId: 's1', mainLeadId: 'm', secondaryLeadIds: ['s1', 's2'] }),
    ).toBe('secondary-leaves')
  })

  it('is main-promote for a main lead with secondaries', () => {
    expect(
      leadSelfAssignMode({ viewerId: 'm', mainLeadId: 'm', secondaryLeadIds: ['s1'] }),
    ).toBe('main-promote')
  })

  it('is main-pick for a main lead alone', () => {
    expect(leadSelfAssignMode({ viewerId: 'm', mainLeadId: 'm', secondaryLeadIds: [] })).toBe(
      'main-pick',
    )
  })
})

describe('newMainCandidates', () => {
  const shiftLeads = [
    shiftLead('viewer', 'ויקי'),
    shiftLead('s-late', 'גיל'),
    shiftLead('s-early', 'תמר'),
    shiftLead('other-b', 'בני'),
    shiftLead('other-a', 'אורי'),
    shiftLead('resp', 'רונית'),
  ]
  const secondaries = [
    secondary('s-late', '2026-12-10T10:00:00Z', 'גיל'),
    secondary('s-early', '2026-12-01T10:00:00Z', 'תמר'),
  ]

  it('leaves out the viewer and the responders of the event', () => {
    const ids = newMainCandidates({
      viewerId: 'viewer',
      secondaries,
      shiftLeads,
      responderIds: ['resp'],
    }).map((person) => person.id)
    expect(ids).not.toContain('viewer')
    expect(ids).not.toContain('resp')
    expect(ids).toHaveLength(4)
  })

  it('lists secondaries first by added_at, then the other shift leads by name', () => {
    const ids = newMainCandidates({
      viewerId: 'viewer',
      secondaries,
      shiftLeads,
      responderIds: ['resp'],
    }).map((person) => person.id)
    expect(ids).toEqual(['s-early', 's-late', 'other-a', 'other-b'])
  })

  it('does not list a secondary who is also a responder', () => {
    const ids = newMainCandidates({
      viewerId: 'viewer',
      secondaries,
      shiftLeads,
      responderIds: ['s-early'],
    }).map((person) => person.id)
    expect(ids).not.toContain('s-early')
  })

  it('does not list a secondary twice', () => {
    const ids = newMainCandidates({
      viewerId: 'viewer',
      secondaries,
      shiftLeads,
      responderIds: [],
    }).map((person) => person.id)
    expect(ids.filter((id) => id === 's-late')).toHaveLength(1)
  })

  it('returns only secondaries when the shift-lead list is empty', () => {
    const ids = newMainCandidates({
      viewerId: 'viewer',
      secondaries,
      shiftLeads: [],
      responderIds: [],
    }).map((person) => person.id)
    expect(ids).toEqual(['s-early', 's-late'])
  })
})

describe('defaultNewMainId', () => {
  it('returns the earliest added secondary', () => {
    expect(
      defaultNewMainId([
        secondary('late', '2026-12-10T10:00:00Z'),
        secondary('early', '2026-12-01T10:00:00Z'),
        secondary('mid', '2026-12-05T10:00:00Z'),
      ]),
    ).toBe('early')
  })

  it('returns null when there are no secondaries', () => {
    expect(defaultNewMainId([])).toBeNull()
  })
})

describe('canConfirmLeadSelfAssign', () => {
  const candidates = [shiftLead('a', 'אורי'), shiftLead('b', 'בני')]

  it('is always true in secondary-leaves, with no chosen id', () => {
    expect(
      canConfirmLeadSelfAssign({ mode: 'secondary-leaves', chosenId: null, candidates: [] }),
    ).toBe(true)
  })

  it.each(['main-pick', 'main-promote'] as const)(
    'is false in %s until the chosen id is one of the candidates',
    (mode) => {
      expect(canConfirmLeadSelfAssign({ mode, chosenId: null, candidates })).toBe(false)
      expect(canConfirmLeadSelfAssign({ mode, chosenId: 'zzz', candidates })).toBe(false)
      expect(canConfirmLeadSelfAssign({ mode, chosenId: 'b', candidates })).toBe(true)
    },
  )

  it('is false in none mode', () => {
    expect(canConfirmLeadSelfAssign({ mode: 'none', chosenId: 'a', candidates })).toBe(false)
  })
})

describe('isOtherLeadInResponderPicker', () => {
  const event = { viewerId: 'me', mainLeadId: 'main', secondaryLeadIds: ['sec'] }

  it('is true for the main lead who is not the viewer', () => {
    expect(isOtherLeadInResponderPicker({ ...event, personId: 'main' })).toBe(true)
  })

  it('is true for a secondary lead who is not the viewer', () => {
    expect(isOtherLeadInResponderPicker({ ...event, personId: 'sec' })).toBe(true)
  })

  it('is false for the viewer, even when the viewer is the main', () => {
    expect(
      isOtherLeadInResponderPicker({ ...event, viewerId: 'main', personId: 'main' }),
    ).toBe(false)
  })

  it('is false for a person who leads nothing on the event', () => {
    expect(isOtherLeadInResponderPicker({ ...event, personId: 'volunteer' })).toBe(false)
  })
})
