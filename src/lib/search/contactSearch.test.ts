import { describe, expect, it } from 'vitest'
import type { UnitContact } from '../contacts'
import type { PersonHit } from '../smartSearchApi'
import { addContacts, contactsForFilter } from './contactSearch'

const contact = (id: string, full_name: string, callsign: string, phone: string | null = '0501234567'): UnitContact => ({
  id, full_name, callsign, phone, email: `${id}@example.com`,
})
const dani = contact('dani', 'דני כהן', '214')
const danit = contact('danit', 'דנית לוי', '21')
const yarden = contact('yarden', 'ירדן דניאלי', 'T402')
const noPhone = contact('guy', 'גיא לוי', '318', null)
const contacts = [dani, danit, yarden, noPhone]

const ids = (rows: { id: string }[]) => rows.map((row) => row.id)
const byText = (text: string) => ids(contactsForFilter(contacts, { intent: 'find', entity: 'both', source: 'new', text }))

describe('contactsForFilter', () => {
  it('finds by full name, by part of a name, and by words in any order', () => {
    expect(byText('דני כהן')).toEqual(['dani'])
    expect(byText('כהן דני')).toEqual(['dani'])
    expect(byText('לוי')).toEqual(['danit', 'guy'])
    expect(byText('ניאל')).toEqual(['yarden'])
  })

  it('finds by או״ק, in any letter case', () => {
    expect(byText('214')).toEqual(['dani'])
    expect(byText('t402')).toEqual(['yarden'])
  })

  it('matches one or two characters only at the start of a name or an או״ק', () => {
    expect(byText('ד')).toEqual(['dani', 'danit', 'yarden'])
    expect(byText('הן')).toEqual([])
    expect(byText('02')).toEqual([])
  })

  it('finds a Hebrew name typed on the English keyboard layout', () => {
    expect(byText('fvi')).toEqual(['dani'])
  })

  it('ignores quote marks', () => {
    expect(byText('״דני״ כהן')).toEqual(['dani'])
  })

  it('finds the person of a sentence by name, or only the people picked for it', () => {
    expect(ids(contactsForFilter(contacts, { intent: 'find', entity: 'both', source: 'new', person: 'גיא' }))).toEqual(['guy'])
    expect(
      ids(contactsForFilter(contacts, { intent: 'find', entity: 'both', source: 'new', person: 'לוי', person_ids: ['guy'] })),
    ).toEqual(['guy'])
  })

  it('finds nobody for a search the contacts cannot answer', () => {
    const find = { intent: 'find', source: 'new', text: 'דני' } as const
    expect(contactsForFilter(contacts, { ...find, entity: 'events' })).toEqual([])
    expect(contactsForFilter(contacts, { ...find, entity: 'people', volunteer_status: 'active_volunteer' })).toEqual([])
    expect(contactsForFilter(contacts, { ...find, entity: 'people', no_shift_from: '2026-12-01', no_shift_to: '2026-12-31' })).toEqual([])
    expect(contactsForFilter(contacts, { intent: 'find', entity: 'both', source: 'new', road: '6' })).toEqual([])
    expect(byText('  ״ ')).toEqual([])
  })
})

describe('addContacts', () => {
  const found = (id: string, full_name: string, callsign: string): PersonHit => ({
    id, full_name, callsign, volunteer_status: 'active_volunteer',
  })

  it('gives the people found their phone, and keeps what the search knows about them', () => {
    expect(addContacts([found('dani', 'דני כהן', '214')], contacts, [dani], 'דני')).toEqual([
      { ...found('dani', 'דני כהן', '214'), phone: '0501234567' },
    ])
  })

  it('adds contacts the search did not return, once each', () => {
    expect(ids(addContacts([found('dani', 'דני כהן', '214')], contacts, [dani, danit], 'דני'))).toEqual(['dani', 'danit'])
  })

  it('puts an exact או״ק first, then the start of a word, then the rest', () => {
    const misspelled = found('other', 'אחר לגמרי', '900')
    const people = addContacts([misspelled, found('dani', 'דני כהן', '214')], contacts, [danit], '21')
    expect(ids(people)).toEqual(['danit', 'dani', 'other'])
  })

  it('keeps a person who is not in the contacts, without a phone', () => {
    const inactive = found('old', 'דני ותיק', '77')
    expect(addContacts([inactive], contacts, [], 'דני')).toEqual([inactive])
  })
})
