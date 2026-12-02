import { describe, expect, it } from 'vitest'
import {
  buildShiftBornFillRpcParams,
  changeShiftBornLead,
  followServerLeadWhenUntouched,
  shiftBornLeadPickerOptions,
  shiftLeadIdToSave,
} from './shiftBornFillLead'
import {
  emptyShiftBornFillDraft,
  resolveShiftBornStash,
  type ShiftBornFillDraft,
} from './shiftBornFill'

const dana = { id: 'u-dana', full_name: 'דנה כהן', callsign: '101' }
const ron = { id: 'u-ron', full_name: 'רון לוי', callsign: '202' }
const yael = { id: 'u-yael', full_name: 'יעל מזרחי', callsign: '303' }

function draft(over: Partial<ShiftBornFillDraft> = {}): ShiftBornFillDraft {
  return { ...emptyShiftBornFillDraft(), ...over }
}

describe('shiftBornLeadPickerOptions', () => {
  it('keeps the list order (the server sorts by full_name) and labels as the regular form does', () => {
    expect(shiftBornLeadPickerOptions([dana, ron], dana.id)).toEqual([
      { value: 'u-dana', label: 'דנה כהן · 101' },
      { value: 'u-ron', label: 'רון לוי · 202' },
    ])
  })

  it('adds the current lead when the list does not contain them, so the picker never shows blank', () => {
    const options = shiftBornLeadPickerOptions([ron], 'u-gone', { full_name: 'גיל בר', callsign: '404' })
    expect(options.map((option) => option.value)).toEqual(['u-gone', 'u-ron'])
    expect(options[0].label).toBe('גיל בר · 404')
  })

  it('does not duplicate the current lead when already listed', () => {
    const options = shiftBornLeadPickerOptions([dana, ron], dana.id, dana)
    expect(options.filter((option) => option.value === dana.id)).toHaveLength(1)
  })

  it('returns an empty list when nobody is loaded and there is no current lead', () => {
    expect(shiftBornLeadPickerOptions([], '')).toEqual([])
  })
})

describe('shiftLeadIdToSave', () => {
  it('is null when the participant left the lead untouched', () => {
    expect(shiftLeadIdToSave(dana.id, dana.id)).toBeNull()
  })

  it('is null for an empty choice (nothing picked, leave unchanged)', () => {
    expect(shiftLeadIdToSave('', dana.id)).toBeNull()
    expect(shiftLeadIdToSave('   ', dana.id)).toBeNull()
  })

  it('is the chosen id when it differs from the saved lead', () => {
    expect(shiftLeadIdToSave(ron.id, dana.id)).toBe('u-ron')
    expect(shiftLeadIdToSave(` ${ron.id} `, dana.id)).toBe('u-ron')
  })

  it('is the chosen id when the event has no saved lead yet', () => {
    expect(shiftLeadIdToSave(ron.id, '')).toBe('u-ron')
    expect(shiftLeadIdToSave(ron.id, null)).toBe('u-ron')
  })
})

describe('changeShiftBornLead', () => {
  it('moves the old main lead into the secondaries, like the regular form', () => {
    const next = changeShiftBornLead({
      previousMainId: dana.id,
      previousMain: dana,
      nextMainId: ron.id,
      secondaries: [],
    })
    expect(next.mainId).toBe('u-ron')
    expect(next.secondaries.map((row) => row.user_id)).toEqual(['u-dana'])
  })

  it('removes the new main lead from the secondaries so nobody is both', () => {
    const next = changeShiftBornLead({
      previousMainId: dana.id,
      previousMain: dana,
      nextMainId: yael.id,
      secondaries: [{ user_id: yael.id, locked: false, full_name: yael.full_name, callsign: yael.callsign }],
    })
    expect(next.secondaries.map((row) => row.user_id)).toEqual(['u-dana'])
  })

  it('changes nothing when the same lead is picked again', () => {
    const secondaries = [{ user_id: ron.id, locked: false, full_name: ron.full_name, callsign: ron.callsign }]
    const next = changeShiftBornLead({
      previousMainId: dana.id,
      previousMain: dana,
      nextMainId: dana.id,
      secondaries,
    })
    expect(next).toEqual({ mainId: 'u-dana', secondaries })
  })
})

describe('changeShiftBornLead edge cases', () => {
  it('keeps the old main once when it is already a secondary', () => {
    const next = changeShiftBornLead({
      previousMainId: dana.id,
      previousMain: dana,
      nextMainId: ron.id,
      secondaries: [{ user_id: dana.id, locked: false, full_name: dana.full_name, callsign: dana.callsign }],
    })
    expect(next.secondaries.map((row) => row.user_id)).toEqual(['u-dana'])
  })

  it('keeps the previous main when the new choice is empty', () => {
    const next = changeShiftBornLead({
      previousMainId: dana.id,
      previousMain: dana,
      nextMainId: '',
      secondaries: [],
    })
    expect(next).toEqual({ mainId: 'u-dana', secondaries: [] })
  })
})

describe('buildShiftBornFillRpcParams', () => {
  const base = {
    eventId: 'e1',
    expectedUpdatedAt: 't1',
    complete: false,
    savedShiftLeadId: dana.id,
  }

  it('leaves p_shift_lead_id out when the lead is unchanged, keeping today\'s behaviour', () => {
    const params = buildShiftBornFillRpcParams({
      ...base,
      draft: draft({ shift_lead_id: dana.id, location: 'מחלף שורק' }),
    })
    expect(params).not.toHaveProperty('p_shift_lead_id')
    expect(params.p_event_id).toBe('e1')
    expect(params.p_expected_updated_at).toBe('t1')
    expect(params.p_location).toBe('מחלף שורק')
    expect(params.p_on_site_patrol).toBe('')
    expect(params.p_complete).toBe(false)
    expect(params.p_emergency_means).toBe(false)
  })

  it('sends the new lead id when the participant changed it', () => {
    const params = buildShiftBornFillRpcParams({
      ...base,
      draft: draft({ shift_lead_id: ron.id }),
    })
    expect(params.p_shift_lead_id).toBe('u-ron')
  })

  it('leaves the key out for a draft that never had the field (older device copy)', () => {
    const params = buildShiftBornFillRpcParams({
      ...base,
      draft: draft({ shift_lead_id: '' }),
    })
    expect(params).not.toHaveProperty('p_shift_lead_id')
  })

  it('keeps the existing mapping of blank police id and road to null', () => {
    const params = buildShiftBornFillRpcParams({
      ...base,
      draft: draft({ police_event_id: '', road_id: '  ' }),
    })
    expect(params.p_police_event_id).toBeNull()
    expect(params.p_road_id).toBeNull()
  })

  it('passes treatment fields and plates through unchanged', () => {
    const treated = [{ vehicle_kind_id: 'k1', quantity: 2 }]
    const params = buildShiftBornFillRpcParams({
      ...base,
      complete: true,
      draft: draft({ treatment_detail: 'פירוט', treatment_notes: 'הערה', treated, road_id: 'r1' }),
    })
    expect(params).toMatchObject({
      p_treatment_detail: 'פירוט',
      p_treatment_notes: 'הערה',
      p_treated: treated,
      p_plates: [],
      p_road_id: 'r1',
      p_complete: true,
    })
  })

  it('sends ניידת במקום trimmed, and cuts it to 16 characters', () => {
    expect(
      buildShiftBornFillRpcParams({
        ...base,
        draft: draft({ on_site_patrol: '  ניידת 4  ' }),
      }).p_on_site_patrol,
    ).toBe('ניידת 4')
    expect(
      buildShiftBornFillRpcParams({
        ...base,
        draft: draft({ on_site_patrol: 'א'.repeat(20) }),
      }).p_on_site_patrol,
    ).toBe('א'.repeat(16))
  })

  it('sends an empty ניידת במקום so clearing the field is stored', () => {
    expect(
      buildShiftBornFillRpcParams({ ...base, draft: draft({ on_site_patrol: '   ' }) })
        .p_on_site_patrol,
    ).toBe('')
  })

  it('adds p_reopen only when reopening', () => {
    expect(buildShiftBornFillRpcParams({ ...base, draft: draft() })).not.toHaveProperty('p_reopen')
    expect(buildShiftBornFillRpcParams({ ...base, draft: draft(), reopen: true }).p_reopen).toBe(true)
  })
})

describe('shift lead in the fill draft', () => {
  it('restores a device copy that picked a different lead than the server', () => {
    const server = { draft: draft({ shift_lead_id: dana.id }), expected_updated_at: 't1' }
    const result = resolveShiftBornStash(server, {
      ...draft({ shift_lead_id: ron.id }),
      base_updated_at: 't1',
    })
    expect(result.restored).toBe(true)
    expect(result.draft.shift_lead_id).toBe('u-ron')
  })

  it('follows a lead a teammate saved when the device copy never touched the picker', () => {
    const server = { draft: draft({ shift_lead_id: ron.id }), expected_updated_at: 't2' }
    const result = resolveShiftBornStash(server, {
      ...draft({ shift_lead_id: dana.id, treatment_notes: 'הערה מהמכשיר' }),
      base_updated_at: 't1',
      base_shift_lead_id: dana.id,
    })
    expect(result.restored).toBe(true)
    expect(result.draft.treatment_notes).toBe('הערה מהמכשיר')
    expect(result.draft.shift_lead_id).toBe('u-ron')
  })

  it('keeps a lead chosen on the device even after a teammate saved another', () => {
    const server = { draft: draft({ shift_lead_id: ron.id }), expected_updated_at: 't2' }
    const result = resolveShiftBornStash(server, {
      ...draft({ shift_lead_id: yael.id }),
      base_updated_at: 't1',
      base_shift_lead_id: dana.id,
    })
    expect(result.draft.shift_lead_id).toBe('u-yael')
  })

  it('does not restore a device copy whose only difference is the lead a teammate moved', () => {
    const server = { draft: draft({ shift_lead_id: ron.id }), expected_updated_at: 't2' }
    const result = resolveShiftBornStash(server, {
      ...draft({ shift_lead_id: dana.id }),
      base_updated_at: 't1',
      base_shift_lead_id: dana.id,
    })
    expect(result.restored).toBe(false)
  })

  it('does not call an identical device copy a restore', () => {
    const server = { draft: draft({ shift_lead_id: dana.id }), expected_updated_at: 't1' }
    const result = resolveShiftBornStash(server, { ...server.draft, base_updated_at: 't1' })
    expect(result.restored).toBe(false)
  })
})

describe('followServerLeadWhenUntouched', () => {
  it('moves an untouched picker to the lead a teammate saved', () => {
    const result = followServerLeadWhenUntouched(draft({ shift_lead_id: dana.id }), dana.id, ron.id)
    expect(result.shift_lead_id).toBe(ron.id)
  })

  it('keeps a lead the participant chose themselves', () => {
    const mine = draft({ shift_lead_id: yael.id })
    expect(followServerLeadWhenUntouched(mine, dana.id, ron.id)).toBe(mine)
  })
})
