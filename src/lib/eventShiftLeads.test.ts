import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { isForeignShiftLeadEvent } from './foreignEventEdit'
import {
  EVENT_SECONDARY_LEADS_EMBED,
  EVENT_FORM_LEADS_SECTION,
  MAIN_LEAD_LABEL,
  MAIN_LEAD_LABEL_SHORT,
  SECONDARY_LEAD_LABEL,
  SECONDARY_LEAD_LOCKED_HINT,
  applySecondaryLeadSelection,
  buildSecondaryLeadOptions,
  canChangeEventMainLead,
  canManageSecondaryLeads,
  canRemoveSecondaryLead,
  createTimeCreatorSecondary,
  eventLeadFieldLabel,
  filterShiftLeadPicker,
  formatLeadPerson,
  formatLeadsCaption,
  formatListLeadCaption,
  formatListLeadTooltip,
  formatSecondaryLeadTrigger,
  mainLeadPickerPeople,
  mapSecondaryLeadRows,
  reassignMainLeads,
  shouldAutoLockSecondary,
  viewerIsEventLead,
  type SecondaryLead,
} from './eventShiftLeads'

const lead = (
  user_id: string,
  extra: Partial<SecondaryLead> = {},
): SecondaryLead => ({
  user_id,
  locked: false,
  full_name: user_id,
  callsign: user_id,
  ...extra,
})

describe('viewerIsEventLead', () => {
  it('is true only for the event main or secondary lead — not a lead-role responder', () => {
    expect(
      viewerIsEventLead({
        viewerId: 'lead',
        shiftLeadId: 'lead',
        secondaryLeadIds: ['sec'],
      }),
    ).toBe(true)
    expect(
      viewerIsEventLead({
        viewerId: 'sec',
        shiftLeadId: 'lead',
        secondaryLeadIds: ['sec'],
      }),
    ).toBe(true)
    expect(
      viewerIsEventLead({
        viewerId: 'responder-who-is-also-a-lead',
        shiftLeadId: 'lead',
        secondaryLeadIds: ['sec'],
      }),
    ).toBe(false)
    expect(
      viewerIsEventLead({
        viewerId: 'lead',
        shiftLeadId: 'other',
      }),
    ).toBe(false)
    expect(viewerIsEventLead({ viewerId: '', shiftLeadId: 'lead' })).toBe(false)
  })
})

describe('canManageSecondaryLeads', () => {
  it('allows shift_lead, admin, and super_admin — not responder-only', () => {
    expect(canManageSecondaryLeads(['shift_lead'])).toBe(true)
    expect(canManageSecondaryLeads(['admin'])).toBe(true)
    expect(canManageSecondaryLeads(['super_admin'])).toBe(true)
    expect(canManageSecondaryLeads(['admin', 'shift_lead'])).toBe(true)
    expect(canManageSecondaryLeads(['responder'])).toBe(false)
    expect(canManageSecondaryLeads([])).toBe(false)
  })
})

describe('canChangeEventMainLead', () => {
  it('lets a creating אחמ״ש pick main before secondaries exist', () => {
    expect(
      canChangeEventMainLead({
        roles: ['shift_lead'],
        eventExists: false,
        viewerIsCurrentMain: true,
        hasSecondaries: false,
      }),
    ).toBe(true)
  })

  it('lets the current main transfer once while there are no secondaries', () => {
    expect(
      canChangeEventMainLead({
        roles: ['shift_lead'],
        eventExists: true,
        viewerIsCurrentMain: true,
        hasSecondaries: false,
      }),
    ).toBe(true)
  })

  it('blocks a non-admin after secondaries exist or when the viewer is not main', () => {
    expect(
      canChangeEventMainLead({
        roles: ['shift_lead'],
        eventExists: true,
        viewerIsCurrentMain: true,
        hasSecondaries: true,
      }),
    ).toBe(false)
    expect(
      canChangeEventMainLead({
        roles: ['shift_lead'],
        eventExists: true,
        viewerIsCurrentMain: false,
        hasSecondaries: false,
      }),
    ).toBe(false)
    expect(
      canChangeEventMainLead({
        roles: ['responder'],
        eventExists: false,
        viewerIsCurrentMain: true,
        hasSecondaries: false,
      }),
    ).toBe(false)
  })

  it('lets admin and super_admin change main after the event exists', () => {
    expect(
      canChangeEventMainLead({
        roles: ['admin'],
        eventExists: true,
        viewerIsCurrentMain: false,
        hasSecondaries: true,
      }),
    ).toBe(true)
    expect(
      canChangeEventMainLead({
        roles: ['super_admin'],
        eventExists: true,
        viewerIsCurrentMain: false,
        hasSecondaries: true,
      }),
    ).toBe(true)
  })
})

describe('canRemoveSecondaryLead', () => {
  it('allows unlocked rows for leads/admins and never locked rows', () => {
    expect(canRemoveSecondaryLead({ roles: ['shift_lead'], locked: false })).toBe(true)
    expect(canRemoveSecondaryLead({ roles: ['admin'], locked: false })).toBe(true)
    expect(canRemoveSecondaryLead({ roles: ['super_admin'], locked: false })).toBe(true)
    expect(canRemoveSecondaryLead({ roles: ['super_admin'], locked: true })).toBe(false)
    expect(canRemoveSecondaryLead({ roles: ['shift_lead'], locked: true })).toBe(false)
    expect(canRemoveSecondaryLead({ roles: ['responder'], locked: false })).toBe(false)
  })
})

describe('foreign-edit popup vs main/secondary', () => {
  it('skips the confirm only for the main אחמ״ש', () => {
    expect(isForeignShiftLeadEvent({ viewerId: 'main', shiftLeadId: 'main' })).toBe(false)
    expect(isForeignShiftLeadEvent({ viewerId: 'secondary', shiftLeadId: 'main' })).toBe(true)
    expect(isForeignShiftLeadEvent({ viewerId: 'other-lead', shiftLeadId: 'main' })).toBe(true)
  })
})

describe('shouldAutoLockSecondary', () => {
  it('locks a non-main אחמ״ש only after a real persist', () => {
    expect(
      shouldAutoLockSecondary({
        viewerId: 'dana',
        mainLeadId: 'omri',
        persistedFieldChange: true,
        viewerHasShiftLead: true,
      }),
    ).toBe(true)
  })

  it('does not add on open, cancel, ביטול, or confirm-without-change', () => {
    expect(
      shouldAutoLockSecondary({
        viewerId: 'dana',
        mainLeadId: 'omri',
        persistedFieldChange: false,
        viewerHasShiftLead: true,
      }),
    ).toBe(false)
  })

  it('does not add the main or a viewer without shift_lead', () => {
    expect(
      shouldAutoLockSecondary({
        viewerId: 'omri',
        mainLeadId: 'omri',
        persistedFieldChange: true,
        viewerHasShiftLead: true,
      }),
    ).toBe(false)
    expect(
      shouldAutoLockSecondary({
        viewerId: 'admin-only',
        mainLeadId: 'omri',
        persistedFieldChange: true,
        viewerHasShiftLead: false,
      }),
    ).toBe(false)
  })
})

describe('createTimeCreatorSecondary', () => {
  it('sets the creating אחמ״ש as a removable secondary when they pick another main', () => {
    expect(createTimeCreatorSecondary({ creatorId: 'omri', mainLeadId: 'dana', responderIds: [] })).toEqual({
      user_id: 'omri',
      locked: false,
    })
  })

  it('does not add the creator when they stay main', () => {
    expect(createTimeCreatorSecondary({ creatorId: 'omri', mainLeadId: 'omri', responderIds: [] }),
    ).toBeNull()
  })

  it('does not add the creator when they are one of the responders', () => {
    expect(
      createTimeCreatorSecondary({ creatorId: 'omri', mainLeadId: 'dana', responderIds: ['omri'] }),
    ).toBeNull()
  })
})

describe('reassignMainLeads', () => {
  it('moves the new main out of secondaries and demotes the old main', () => {
    const next = reassignMainLeads({
      previousMainId: 'omri',
      nextMainId: 'dana',
      previousMain: { full_name: 'עמרי', callsign: 'Admin' },
      secondaries: [lead('dana', { full_name: 'דנה', callsign: 'D1' }), lead('gil')],
    })
    expect(next.mainId).toBe('dana')
    expect(next.secondaries.map((row) => row.user_id)).toEqual(['gil', 'omri'])
    expect(next.secondaries.find((row) => row.user_id === 'omri')).toMatchObject({
      user_id: 'omri',
      locked: false,
      full_name: 'עמרי',
      callsign: 'Admin',
    })
  })

  it('does not demote an old main who is a responder', () => {
    const next = reassignMainLeads({
      previousMainId: 'omri',
      nextMainId: 'dana',
      previousMain: { full_name: 'עמרי', callsign: 'Admin' },
      responderIds: ['omri'],
      secondaries: [lead('dana'), lead('gil')],
    })
    expect(next.mainId).toBe('dana')
    expect(next.secondaries.map((row) => row.user_id)).toEqual(['gil'])
  })

  it('keeps a locked old main locked when they are demoted', () => {
    const next = reassignMainLeads({
      previousMainId: 'omri',
      nextMainId: 'dana',
      previousMain: { full_name: 'עמרי', callsign: 'Admin' },
      previousMainLocked: true,
      secondaries: [],
    })
    expect(next.secondaries).toEqual([
      lead('omri', { locked: true, full_name: 'עמרי', callsign: 'Admin' }),
    ])
  })

  it('is a no-op when the main does not change', () => {
    const secondaries = [lead('gil')]
    expect(
      reassignMainLeads({
        previousMainId: 'omri',
        nextMainId: 'omri',
        previousMain: { full_name: 'עמרי', callsign: 'Admin' },
        secondaries,
      }),
    ).toEqual({ mainId: 'omri', secondaries })
  })
})

describe('buildSecondaryLeadOptions', () => {
  const candidates = [
    { id: 'omri', full_name: 'עמרי לנדמן', callsign: 'Admin' },
    { id: 'dana', full_name: 'דנה כהן', callsign: 'D1' },
    { id: 'gil', full_name: 'גיל אבן', callsign: 'G1' },
  ]

  it('pins selected secondaries above the remaining candidates and drops the main', () => {
    const options = buildSecondaryLeadOptions({
      candidates,
      selected: [lead('gil', { full_name: 'גיל אבן', callsign: 'G1' })],
      mainLeadId: 'omri',
      roles: ['shift_lead'],
    })
    expect(options.map((row) => row.id)).toEqual(['gil', 'dana'])
    expect(options[0]).toMatchObject({ selected: true, removable: true })
    expect(options[1]).toMatchObject({ selected: false, removable: true })
  })

  it('marks a locked secondary as non-removable', () => {
    const options = buildSecondaryLeadOptions({
      candidates,
      selected: [lead('dana', { locked: true, full_name: 'דנה כהן', callsign: 'D1' })],
      mainLeadId: 'omri',
      roles: ['super_admin'],
    })
    expect(options[0]).toMatchObject({ id: 'dana', selected: true, removable: false })
  })

  it('falls back to the stored name when the picker list misses the person', () => {
    const options = buildSecondaryLeadOptions({
      candidates: [],
      selected: [lead('dana', { full_name: 'דנה כהן', callsign: 'D1' })],
      mainLeadId: 'omri',
      roles: ['shift_lead'],
    })
    expect(options).toEqual([
      { id: 'dana', full_name: 'דנה כהן', callsign: 'D1', selected: true, removable: true },
    ])
  })
})

describe('applySecondaryLeadSelection', () => {
  const candidates = [
    { id: 'dana', full_name: 'דנה כהן', callsign: 'D1' },
    { id: 'gil', full_name: 'גיל אבן', callsign: 'G1' },
  ]

  it('adds a picked person and keeps existing rows with their lock + profile data', () => {
    expect(
      applySecondaryLeadSelection({
        values: ['dana', 'gil'],
        current: [lead('dana', { locked: true, full_name: 'דנה כהן', callsign: 'D1' })],
        candidates,
        mainLeadId: 'omri',
        roles: ['shift_lead'],
      }),
    ).toEqual([
      lead('dana', { locked: true, full_name: 'דנה כהן', callsign: 'D1' }),
      lead('gil', { full_name: 'גיל אבן', callsign: 'G1' }),
    ])
  })

  it('removes an unlocked person that was toggled off', () => {
    expect(
      applySecondaryLeadSelection({
        values: ['gil'],
        current: [
          lead('dana', { full_name: 'דנה כהן', callsign: 'D1' }),
          lead('gil', { full_name: 'גיל אבן', callsign: 'G1' }),
        ],
        candidates,
        mainLeadId: 'omri',
        roles: ['shift_lead'],
      }).map((row) => row.user_id),
    ).toEqual(['gil'])
  })

  it('never drops a locked secondary, and never keeps the main as secondary', () => {
    expect(
      applySecondaryLeadSelection({
        values: ['omri'],
        current: [lead('dana', { locked: true, full_name: 'דנה כהן', callsign: 'D1' })],
        candidates,
        mainLeadId: 'omri',
        roles: ['admin'],
      }),
    ).toEqual([lead('dana', { locked: true, full_name: 'דנה כהן', callsign: 'D1' })])
  })
})

describe('formatSecondaryLeadTrigger', () => {
  it('stays compact: one name, then +N — no chip list on the form', () => {
    expect(formatSecondaryLeadTrigger([])).toBe('')
    expect(formatSecondaryLeadTrigger([{ full_name: 'דנה כהן', callsign: 'D1' }])).toBe('דנה כהן')
    expect(
      formatSecondaryLeadTrigger([
        { full_name: 'דנה כהן', callsign: 'D1' },
        { full_name: 'גיל אבן', callsign: 'G1' },
      ]),
    ).toBe('דנה כהן +1')
  })
})

describe('filterShiftLeadPicker', () => {
  const people = [
    { id: 'a', full_name: 'דנה כהן', callsign: 'D1' },
    { id: 'b', full_name: 'עמרי לנדמן', callsign: 'Admin' },
  ]

  it('drops excluded ids and matches name or או״ק', () => {
    expect(filterShiftLeadPicker(people, ['a'], '').map((row) => row.id)).toEqual(['b'])
    expect(filterShiftLeadPicker(people, [], 'דנה').map((row) => row.id)).toEqual(['a'])
    expect(filterShiftLeadPicker(people, [], 'admin').map((row) => row.id)).toEqual(['b'])
  })

  it('leaves out the responders of the event', () => {
    expect(
      filterShiftLeadPicker(people, [], '', ['a']).map((row) => row.id),
    ).toEqual(['b'])
    expect(
      filterShiftLeadPicker(people, ['b'], 'דנה', ['a']).map((row) => row.id),
    ).toEqual([])
  })

  it('keeps everyone when the event has no responders', () => {
    expect(
      filterShiftLeadPicker(people, [], '', []).map((row) => row.id),
    ).toEqual(['a', 'b'])
  })
})

describe('mapSecondaryLeadRows', () => {
  it('maps nested profile rows and drops incomplete ids', () => {
    expect(
      mapSecondaryLeadRows([
        {
          user_id: 'dana',
          locked: true,
          profile: { full_name: 'דנה', callsign: 'D1' },
        },
        { user_id: '  ' },
      ]),
    ).toEqual([
      { user_id: 'dana', locked: true, added_at: undefined, full_name: 'דנה', callsign: 'D1' },
    ])
  })
})

describe('lead copy', () => {
  it('uses אחמ״ש until a secondary exists, then אחמ״ש ראשי / אחמ״ש משני', () => {
    expect(eventLeadFieldLabel(false)).toBe(MAIN_LEAD_LABEL_SHORT)
    expect(eventLeadFieldLabel(true)).toBe(MAIN_LEAD_LABEL)
    expect(EVENT_FORM_LEADS_SECTION).toBe('אחמ״ש/ים')
    expect(SECONDARY_LEAD_LABEL).toBe('אחמ״ש משני')
    expect(SECONDARY_LEAD_LOCKED_HINT).toBe('נוסף אוטומטית בעריכה — לא ניתן להסיר')
  })

  it('formats name · או״ק and joins secondaries for detail / form / reel', () => {
    expect(formatLeadPerson({ full_name: 'דנה כהן', callsign: 'D1' })).toBe('דנה כהן · D1')
    expect(
      formatLeadsCaption(
        { full_name: 'דנה כהן', callsign: 'D1' },
        [{ full_name: 'עמרי', callsign: 'Admin' }],
      ),
    ).toBe('דנה כהן · D1 · עמרי · Admin')
  })

  it('lists main + overflow count, not secondary names', () => {
    const main = { full_name: 'דנה כהן', callsign: 'D1' }
    const secondaries = [
      { full_name: 'עמרי', callsign: 'Admin' },
      { full_name: 'גיא', callsign: 'G1' },
    ]
    expect(formatListLeadCaption(main, secondaries, { overflowCount: true })).toBe(
      'דנה כהן · D1 +2',
    )
    expect(formatListLeadCaption(main, secondaries)).toBe('דנה כהן · D1')
    expect(formatListLeadTooltip(secondaries)).toBe('עמרי · Admin · גיא · G1')
  })
})

describe('participation status does not lock a secondary lead', () => {
  const sql = readFileSync(
    resolve(
      dirname(fileURLToPath(import.meta.url)),
      '../../supabase/migrations/20261015130000_skip_auto_secondary_on_participation_status.sql',
    ),
    'utf8',
  )

  it('lets an event delete remove a locked secondary lead', () => {
    const sql = readFileSync(
      resolve(
        dirname(fileURLToPath(import.meta.url)),
        '../../supabase/migrations/20261105210000_delete_event_with_locked_secondary.sql',
      ),
      'utf8',
    )
    expect(sql).toContain("current_setting('yahpaz.deleting_event_id', true)")
    expect(sql).toContain('לא ניתן להסיר אחמ״ש משני שננעל בעריכה.')
  })

  it('skips auto-secondary inside the participation status refresh', () => {
    expect(sql).toContain("set_config('yahpaz.skip_auto_secondary', '1', true)")
    expect(sql).toContain("current_setting('yahpaz.skip_auto_secondary', true)")
    expect(sql).toContain('disable trigger event_secondary_leads_enforce')
  })
})

describe('event_secondary_leads migration', () => {
  const sql = readFileSync(
    resolve(dirname(fileURLToPath(import.meta.url)), '../../supabase/migrations/20260903140000_event_secondary_leads.sql'),
    'utf8',
  )

  it('keeps main on events.shift_lead_id and adds a secondary table with lock + RLS', () => {
    expect(sql).toContain('create table public.event_secondary_leads')
    expect(sql).toContain('locked boolean not null default false')
    expect(sql).toContain("primary key (event_id, user_id)")
    expect(sql).toContain('list_shift_lead_profiles')
    expect(sql).toContain('upsert_locked_secondary_lead')
    expect(sql).toContain('רק מנהל יכול להחליף אחמ״ש ראשי.')
    expect(sql).toContain('לא ניתן להסיר אחמ״ש משני שננעל בעריכה.')
    expect(EVENT_SECONDARY_LEADS_EMBED).toContain('profiles!event_secondary_leads_user_id_fkey')
  })
})

describe('mainLeadPickerPeople', () => {
  const people = [
    { id: 'omri', full_name: 'Omri', callsign: '1' },
    { id: 'dana', full_name: 'Dana', callsign: '2' },
    { id: 'rami', full_name: 'Rami', callsign: '3' },
  ]

  it('hides responders from the main lead options', () => {
    const ids = mainLeadPickerPeople({
      people,
      responderIds: ['rami'],
      currentMainId: 'omri',
      shiftBorn: false,
    }).map((person) => person.id)
    expect(ids).toEqual(['omri', 'dana'])
  })

  it('keeps the current main even when they are also a responder', () => {
    const ids = mainLeadPickerPeople({
      people,
      responderIds: ['omri'],
      currentMainId: 'omri',
      shiftBorn: false,
    }).map((person) => person.id)
    expect(ids).toContain('omri')
  })

  it('does not filter responders on a shift-born event', () => {
    const ids = mainLeadPickerPeople({
      people,
      responderIds: ['dana', 'rami'],
      currentMainId: 'omri',
      shiftBorn: true,
    }).map((person) => person.id)
    expect(ids).toEqual(['omri', 'dana', 'rami'])
  })
})
