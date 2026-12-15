import { describe, expect, it } from 'vitest'
import { matchProfiles } from '../../supabase/functions/_shared/volunteerSyncMatch'

function fakeVolunteer(overrides: Record<string, unknown> = {}) {
  return {
    id: '1',
    callsign: 'A100',
    oldCallsigns: [] as string[],
    status: 'עצמאי',
    phone: '0500000001',
    shiftsOnly: false,
    ...overrides,
  }
}

function fakeProfile(overrides: Record<string, unknown> = {}) {
  return {
    id: 'profile-1',
    callsign: 'A100',
    phone: '0500000001',
    volunteerSystemCallsign: null as string | null,
    deletedAt: null as string | null,
    isAppReviewDemo: false,
    ...overrides,
  }
}

describe('matchProfiles', () => {
  it('matches a profile by its callsign', () => {
    const result = matchProfiles([fakeVolunteer()], [fakeProfile()])
    expect(result.matches).toHaveLength(1)
    expect(result.matches[0]).toMatchObject({ profileId: 'profile-1', via: 'callsign' })
    expect(result.matches[0].volunteer.callsign).toBe('A100')
  })

  it('ignores case and spaces in a callsign match', () => {
    const result = matchProfiles(
      [fakeVolunteer({ callsign: ' a100 ' })],
      [fakeProfile({ callsign: 'A100' })],
    )
    expect(result.matches.map((match) => match.profileId)).toEqual(['profile-1'])
  })

  it('lets an existing link beat a callsign match', () => {
    const linked = fakeProfile({ id: 'linked', callsign: 'Z999', volunteerSystemCallsign: 'A100' })
    const byCallsign = fakeProfile({ id: 'by-callsign', callsign: 'A100' })
    const result = matchProfiles([fakeVolunteer()], [byCallsign, linked])
    expect(result.matches).toHaveLength(1)
    expect(result.matches[0]).toMatchObject({ profileId: 'linked', via: 'link' })
  })

  it('matches an old callsign only when no current callsign matches', () => {
    const volunteer = fakeVolunteer({ callsign: 'A200', oldCallsigns: ['B7'] })
    const onlyOld = matchProfiles([volunteer], [fakeProfile({ callsign: 'B7' })])
    expect(onlyOld.matches[0]).toMatchObject({ profileId: 'profile-1', via: 'old_callsign' })

    const both = matchProfiles(
      [volunteer],
      [fakeProfile({ id: 'old-holder', callsign: 'B7' }), fakeProfile({ id: 'current-holder', callsign: 'A200' })],
    )
    expect(both.matches).toHaveLength(1)
    expect(both.matches[0]).toMatchObject({ profileId: 'current-holder', via: 'callsign' })
  })

  it('skips both outside records when two resolve to one profile', () => {
    const first = fakeVolunteer({ id: '1', callsign: 'A100' })
    const second = fakeVolunteer({ id: '2', callsign: 'A101', oldCallsigns: ['A100'] })
    const profile = fakeProfile({ callsign: 'A100' })
    const result = matchProfiles([first, second], [profile])
    expect(result.matches).toEqual([])
    expect(result.ambiguous.map((entry) => entry.callsign).sort()).toEqual(['A100', 'A101'])
  })

  it('never matches a deleted profile', () => {
    const result = matchProfiles([fakeVolunteer()], [fakeProfile({ deletedAt: '2026-01-01T00:00:00Z' })])
    expect(result.matches).toEqual([])
  })

  it('never matches a demo profile', () => {
    const result = matchProfiles([fakeVolunteer()], [fakeProfile({ isAppReviewDemo: true })])
    expect(result.matches).toEqual([])
  })

  it('does not follow the link of a deleted profile', () => {
    const deleted = fakeProfile({
      id: 'deleted',
      callsign: 'Z1',
      volunteerSystemCallsign: 'A100',
      deletedAt: '2026-01-01T00:00:00Z',
    })
    const live = fakeProfile({ id: 'live', callsign: 'A100' })
    const result = matchProfiles([fakeVolunteer()], [deleted, live])
    expect(result.matches.map((match) => match.profileId)).toEqual(['live'])
  })

  it('reports a phone mismatch but still matches', () => {
    const result = matchProfiles([fakeVolunteer({ phone: '0500000001' })], [fakeProfile({ phone: '0500000002' })])
    expect(result.matches).toHaveLength(1)
    expect(result.matches[0].phoneMismatch).toBe(true)
  })

  it('compares phones by their last 9 digits', () => {
    const result = matchProfiles(
      [fakeVolunteer({ phone: '050-000-0001' })],
      [fakeProfile({ phone: '+972500000001' })],
    )
    expect(result.matches[0].phoneMismatch).toBe(false)
  })

  it('does not call a missing phone a mismatch', () => {
    const result = matchProfiles([fakeVolunteer({ phone: '' })], [fakeProfile({ phone: null })])
    expect(result.matches[0].phoneMismatch).toBe(false)
  })

  it.each(['טכני', 'עזב/פרש'])('never matches a %s record', (status) => {
    const ignored = fakeVolunteer({ callsign: '998', status })
    const result = matchProfiles([ignored], [fakeProfile({ callsign: '998' })])
    expect(result.matches).toEqual([])
    expect(result.ignored.map((entry) => entry.callsign)).toEqual(['998'])
  })

  it('lists a linked profile whose record is now עזב/פרש as missing, with no match', () => {
    const linked = fakeProfile({ id: 'p1', callsign: '489', volunteerSystemCallsign: '489' })
    const result = matchProfiles([fakeVolunteer({ callsign: '489', status: 'עזב/פרש' })], [linked])
    expect(result.matches).toEqual([])
    expect(result.missingLinked).toEqual([{ profileId: 'p1', callsign: '489' }])
  })

  it('lists a link whose outside record disappeared, and keeps no match for it', () => {
    const linked = fakeProfile({ id: 'orphan', callsign: 'Q1', volunteerSystemCallsign: 'GONE1' })
    const result = matchProfiles([fakeVolunteer()], [linked])
    expect(result.missingLinked).toEqual([{ profileId: 'orphan', callsign: 'GONE1' }])
  })

  it('does not match a profile with no callsign match at all', () => {
    const result = matchProfiles([fakeVolunteer()], [fakeProfile({ callsign: 'Q1' })])
    expect(result.matches).toEqual([])
    expect(result.missingLinked).toEqual([])
  })
})
