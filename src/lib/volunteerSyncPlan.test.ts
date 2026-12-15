import { describe, expect, it } from 'vitest'
import { buildSyncPlan } from '../../supabase/functions/_shared/volunteerSyncPlan'

const TODAY = '2026-12-15'

function fakeVolunteer(callsign: string, overrides: Record<string, unknown> = {}) {
  return {
    id: `v-${callsign}`,
    callsign,
    oldCallsigns: [] as string[],
    status: 'עצמאי',
    phone: '0500000001',
    shiftsOnly: false,
    ...overrides,
  }
}

function fakeProfile(id: string, callsign: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    callsign,
    phone: '0500000001',
    volunteerSystemCallsign: callsign as string | null,
    deletedAt: null as string | null,
    isAppReviewDemo: false,
    volunteerStatus: 'active_volunteer',
    availability: 'available' as 'available' | 'unavailable',
    availableFrom: null as string | null,
    availabilityOverrideAt: null as string | null,
    availabilityOverrideAbsenceIds: null as string[] | null,
    ...overrides,
  }
}

function fakeAbsence(id: string, callsign: string, from: string, to: string) {
  return { id, callsign, from, to }
}

function planFor(input: {
  volunteers: ReturnType<typeof fakeVolunteer>[]
  profiles: ReturnType<typeof fakeProfile>[]
  absences?: ReturnType<typeof fakeAbsence>[]
}) {
  return buildSyncPlan({ volunteers: input.volunteers, profiles: input.profiles, absences: input.absences ?? [], today: TODAY })
}

describe('buildSyncPlan: only changed rows', () => {
  it('produces no entries when all 168 linked profiles already match', () => {
    const volunteers = Array.from({ length: 168 }, (_, index) => fakeVolunteer(`A${index}`))
    const profiles = Array.from({ length: 168 }, (_, index) => fakeProfile(`p${index}`, `A${index}`))
    const plan = planFor({ volunteers, profiles })
    expect(plan.links).toEqual([])
    expect(plan.statuses).toEqual([])
    expect(plan.availability).toEqual([])
  })

  it('writes a status entry only for the profile whose status differs', () => {
    const plan = planFor({
      volunteers: [fakeVolunteer('A1'), fakeVolunteer('A2', { status: 'חניכה בסיסית' })],
      profiles: [fakeProfile('p1', 'A1'), fakeProfile('p2', 'A2')],
    })
    expect(plan.statuses).toEqual([{ profile_id: 'p2', callsign: 'A2', volunteer_status: 'basic_training' }])
  })

  it('overwrites administration with the outside value', () => {
    const plan = planFor({
      volunteers: [fakeVolunteer('A1')],
      profiles: [fakeProfile('p1', 'A1', { volunteerStatus: 'administration' })],
    })
    expect(plan.statuses).toEqual([{ profile_id: 'p1', callsign: 'A1', volunteer_status: 'active_volunteer' }])
  })

  it('writes no availability entry when the stored value already equals the desired one', () => {
    const plan = planFor({
      volunteers: [fakeVolunteer('A1')],
      profiles: [fakeProfile('p1', 'A1', { availability: 'unavailable', availableFrom: '2026-12-21' })],
      absences: [fakeAbsence('1', 'A1', '2026-12-10', '2026-12-20')],
    })
    expect(plan.availability).toEqual([])
  })
})

describe('buildSyncPlan: links and statuses', () => {
  it('links an unlinked profile whose callsign matches, with its status in the same plan', () => {
    const plan = planFor({
      volunteers: [fakeVolunteer('A1', { status: 'חניכה טלפונית' })],
      profiles: [fakeProfile('p1', 'A1', { volunteerSystemCallsign: null })],
    })
    expect(plan.links).toEqual([{ profile_id: 'p1', callsign: 'A1' }])
    expect(plan.statuses).toEqual([{ profile_id: 'p1', callsign: 'A1', volunteer_status: 'phone_training' }])
  })

  it('carries status entries only for linked or newly linked profiles', () => {
    const plan = planFor({
      volunteers: [fakeVolunteer('A1', { status: 'חניכה בסיסית' })],
      profiles: [
        fakeProfile('p1', 'A1'),
        fakeProfile('stranger', 'Q9', { volunteerSystemCallsign: null, volunteerStatus: 'basic_training' }),
      ],
    })
    expect(plan.statuses.map((entry) => entry.profile_id)).toEqual(['p1'])
    expect(plan.links).toEqual([])
  })

  it('gives a new Yahpaz account a link on the next plan once its callsign appears', () => {
    const volunteers = [fakeVolunteer('A1'), fakeVolunteer('A77')]
    const before = planFor({ volunteers: [fakeVolunteer('A1')], profiles: [fakeProfile('p1', 'A1')] })
    expect(before.links).toEqual([])

    const newAccount = fakeProfile('new', 'a77', { volunteerSystemCallsign: null })
    const after = planFor({ volunteers, profiles: [fakeProfile('p1', 'A1'), newAccount] })
    expect(after.links).toEqual([{ profile_id: 'new', callsign: 'A77' }])
  })

  it.each(['טכני', 'עזב/פרש'])('does not link a profile for a %s record', (status) => {
    const plan = planFor({
      volunteers: [fakeVolunteer('998', { status })],
      profiles: [fakeProfile('p1', '998', { volunteerSystemCallsign: null })],
      absences: [fakeAbsence('1', '998', '2026-12-10', '2026-12-20')],
    })
    expect(plan.links).toEqual([])
    expect(plan.statuses).toEqual([])
    expect(plan.availability).toEqual([])
    expect(plan.notes.ignored).toEqual(['998'])
  })

  it('leaves a linked profile alone once its outside status becomes עזב/פרש', () => {
    const plan = planFor({
      volunteers: [fakeVolunteer('489', { status: 'עזב/פרש' })],
      profiles: [fakeProfile('p1', '489', { volunteerStatus: 'basic_training' })],
      absences: [fakeAbsence('1', '489', '2026-12-10', '2026-12-20')],
    })
    expect(plan.links).toEqual([])
    expect(plan.statuses).toEqual([])
    expect(plan.availability).toEqual([])
    expect(plan.notes.ignored).toEqual(['489'])
    expect(plan.notes.missingLinked).toEqual(['489'])
  })

  it('links neither profile when two outside records resolve to one profile', () => {
    const plan = planFor({
      volunteers: [fakeVolunteer('A1'), fakeVolunteer('A2', { oldCallsigns: ['A1'] })],
      profiles: [fakeProfile('p1', 'A1', { volunteerSystemCallsign: null })],
    })
    expect(plan.links).toEqual([])
    expect(plan.statuses).toEqual([])
  })

  it('keeps the status and reports the value for an unknown outside status', () => {
    const plan = planFor({
      volunteers: [fakeVolunteer('A1', { status: 'סטטוס חדש' })],
      profiles: [fakeProfile('p1', 'A1', { volunteerStatus: 'basic_training' })],
    })
    expect(plan.statuses).toEqual([])
    expect(plan.unknownStatuses).toEqual(['סטטוס חדש'])
  })
})

describe('buildSyncPlan: availability and overrides', () => {
  const coveringAbsence = fakeAbsence('abs-1', 'A1', '2026-12-10', '2026-12-20')

  it('plans unavailable until the day after the end for a covering absence, guarded by the stored values', () => {
    const plan = planFor({
      volunteers: [fakeVolunteer('A1')],
      profiles: [fakeProfile('p1', 'A1')],
      absences: [coveringAbsence],
    })
    expect(plan.availability).toEqual([
      {
        profile_id: 'p1',
        availability: 'unavailable',
        available_from: '2026-12-21',
        expected_availability: 'available',
        expected_available_from: null,
        expected_override_at: null,
        clear_override: false,
      },
    ])
  })

  it('plans available again when the absence is over', () => {
    const plan = planFor({
      volunteers: [fakeVolunteer('A1')],
      profiles: [fakeProfile('p1', 'A1', { availability: 'unavailable', availableFrom: '2026-12-15' })],
      absences: [fakeAbsence('abs-1', 'A1', '2026-12-01', '2026-12-14')],
    })
    expect(plan.availability).toHaveLength(1)
    expect(plan.availability[0]).toMatchObject({
      availability: 'available',
      available_from: null,
      expected_availability: 'unavailable',
      expected_available_from: '2026-12-15',
    })
  })

  it('matches absences to the profile by callsign ignoring case and spaces', () => {
    const plan = planFor({
      volunteers: [fakeVolunteer('A1')],
      profiles: [fakeProfile('p1', 'A1')],
      absences: [fakeAbsence('abs-1', ' a1 ', '2026-12-10', '2026-12-20')],
    })
    expect(plan.availability).toHaveLength(1)
  })

  it('does not apply another person absence', () => {
    const plan = planFor({
      volunteers: [fakeVolunteer('A1'), fakeVolunteer('A2')],
      profiles: [fakeProfile('p1', 'A1'), fakeProfile('p2', 'A2')],
      absences: [fakeAbsence('abs-2', 'A2', '2026-12-10', '2026-12-20')],
    })
    expect(plan.availability.map((entry) => entry.profile_id)).toEqual(['p2'])
  })

  it('produces absences but no availability entry while an override holds', () => {
    const plan = planFor({
      volunteers: [fakeVolunteer('A1')],
      profiles: [
        fakeProfile('p1', 'A1', {
          availabilityOverrideAt: '2026-12-12T08:00:00Z',
          availabilityOverrideAbsenceIds: ['abs-1'],
        }),
      ],
      absences: [coveringAbsence],
    })
    expect(plan.availability).toEqual([])
    expect(plan.absences).toEqual([
      { id: 'abs-1', callsign: 'A1', starts_on: '2026-12-10', ends_on: '2026-12-20' },
    ])
  })

  it('clears an ended override and writes the system value, guarded by the override stamp', () => {
    const plan = planFor({
      volunteers: [fakeVolunteer('A1')],
      profiles: [
        fakeProfile('p1', 'A1', {
          availabilityOverrideAt: '2026-12-01T08:00:00Z',
          availabilityOverrideAbsenceIds: ['gone'],
        }),
      ],
      absences: [coveringAbsence],
    })
    expect(plan.availability).toEqual([
      {
        profile_id: 'p1',
        availability: 'unavailable',
        available_from: '2026-12-21',
        expected_availability: 'available',
        expected_available_from: null,
        expected_override_at: '2026-12-01T08:00:00Z',
        clear_override: true,
      },
    ])
  })

  it('clears an ended override even when the value already matches', () => {
    const plan = planFor({
      volunteers: [fakeVolunteer('A1')],
      profiles: [
        fakeProfile('p1', 'A1', {
          availabilityOverrideAt: '2026-12-01T08:00:00Z',
          availabilityOverrideAbsenceIds: [],
        }),
      ],
    })
    expect(plan.availability).toHaveLength(1)
    expect(plan.availability[0]).toMatchObject({ clear_override: true, availability: 'available' })
  })

  it('plans no availability for a profile that is not linked to any outside record', () => {
    const plan = planFor({
      volunteers: [fakeVolunteer('A1')],
      profiles: [fakeProfile('stranger', 'Q9', { volunteerSystemCallsign: null })],
      absences: [coveringAbsence],
    })
    expect(plan.availability).toEqual([])
  })
})

describe('buildSyncPlan: absences, counts and mode', () => {
  it('stores every outside absence with plan field names', () => {
    const plan = planFor({
      volunteers: [fakeVolunteer('A1')],
      profiles: [fakeProfile('p1', 'A1')],
      absences: [fakeAbsence('abs-1', 'A1', '2027-02-01', '2027-02-05'), fakeAbsence('abs-9', 'Z9', '2026-12-30', '2026-12-31')],
    })
    expect(plan.absences).toEqual([
      { id: 'abs-1', callsign: 'A1', starts_on: '2027-02-01', ends_on: '2027-02-05' },
      { id: 'abs-9', callsign: 'Z9', starts_on: '2026-12-30', ends_on: '2026-12-31' },
    ])
    expect(plan.counts).toEqual({ volunteers: 1, absences: 2 })
  })

  it('shows a future absence without changing availability today', () => {
    const plan = planFor({
      volunteers: [fakeVolunteer('A1')],
      profiles: [fakeProfile('p1', 'A1')],
      absences: [fakeAbsence('abs-1', 'A1', '2027-02-01', '2027-02-05')],
    })
    expect(plan.availability).toEqual([])
    expect(plan.absences).toHaveLength(1)
  })

  it('produces the same plan in report mode and live mode', () => {
    const base = {
      volunteers: [fakeVolunteer('A1', { status: 'חניכה בסיסית' })],
      profiles: [fakeProfile('p1', 'A1', { volunteerSystemCallsign: null })],
      absences: [fakeAbsence('abs-1', 'A1', '2026-12-10', '2026-12-20')],
      today: TODAY,
    }
    const reportPlan = buildSyncPlan(Object.assign({}, base, { mode: 'report' }))
    const livePlan = buildSyncPlan(Object.assign({}, base, { mode: 'live' }))
    expect(livePlan).toEqual(reportPlan)
    expect(reportPlan.links).toHaveLength(1)
  })

  it('does not change its input', () => {
    const profiles = [fakeProfile('p1', 'A1')]
    const snapshot = JSON.stringify(profiles)
    planFor({ volunteers: [fakeVolunteer('A1', { status: 'חניכה בסיסית' })], profiles })
    expect(JSON.stringify(profiles)).toBe(snapshot)
  })
})
