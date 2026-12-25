import { describe, expect, it } from 'vitest'
import type { ConditionField, ConditionOp, SearchCondition } from '../../../supabase/functions/_shared/smartSearchConditions'
import type { SmartSearchFilter } from '../../../supabase/functions/_shared/smartSearchFilter'
import { chipsForFilter, removeChip, sectionOrder } from '../smartSearch'
import { chosenValue, conditionLabel, withConditionValue, withEditedCondition } from './conditions'
import { handOffExpansion, prepareQuery, takeExpansion, type SearchApi } from './prepareQuery'
import { canExpandToArchive, filterForRole } from './searchRole'

const condition = (field: ConditionField, op: ConditionOp, ...values: string[]): SearchCondition => ({ field, op, values })
const search = (...conditions: SearchCondition[]): SmartSearchFilter => ({ intent: 'find', entity: 'events', source: 'new', conditions })
const mine = condition('mine', 'is', 'responder')
const shiftOnly = condition('origin', 'is', 'shift')
const noKm = condition('missing', 'is', 'km')

describe('conditionLabel', () => {
  it.each([
    [mine, 'התנדבתי באירוע'],
    [condition('lead', 'is', 'מוטי'), 'אחמ״ש: מוטי'],
    [condition('lead', 'is_not', 'מוטי'), 'לא אחמ״ש: מוטי'],
    [shiftOnly, 'אירועי משמרת'],
    [condition('origin', 'is_not', 'shift'), 'בלי אירועי משמרת'],
    [condition('vehicle_kind', 'is', 'אוטובוס', 'מיניבוס'), 'סוג רכב: אוטובוס או מיניבוס'],
    [condition('vehicle_count', 'exactly', '1'), 'רכב אחד'],
    [condition('vehicle_count', 'at_least', '3'), 'לפחות 3 רכבים'],
    [condition('responder_count', 'at_most', '2'), 'עד 2 מתנדבים'],
    [condition('km', 'at_least', '100'), 'לפחות 100 ק״מ'],
    [noKm, 'חסר: ק״מ'],
    [condition('missing', 'is_not', 'photos'), 'יש: תמונות'],
    [condition('cancelled', 'is', 'yes'), 'מבוטלים בלבד'],
    [condition('weekday', 'is', '5', '6'), 'ביום שישי או שבת'],
    [condition('hours', 'is', '22:00', '06:00'), 'בין 22:00 ל־06:00'],
  ])('%j reads %s', (c, label) => {
    expect(conditionLabel(c)).toBe(label)
  })
})

describe('condition chips', () => {
  it('show every condition, and removing one keeps the other', () => {
    const filter = search(mine, shiftOnly)
    expect(chipsForFilter(filter).map((chip) => chip.label)).toEqual(['התנדבתי באירוע', 'אירועי משמרת'])
    expect(removeChip(filter, 'condition:0').conditions).toEqual([shiftOnly])
  })
  it('removing the last one leaves a plain search', () => {
    expect(removeChip(search(mine), 'condition:0')).toEqual({ intent: 'find', entity: 'events', source: 'new' })
  })
})

describe('picking a condition by hand', () => {
  it('replaces the same field and keeps the others', () => {
    const next = withConditionValue(search(mine, shiftOnly), 'origin', 'regular')
    expect(next.conditions).toEqual([mine, condition('origin', 'is', 'regular')])
    expect(chosenValue(next, 'origin')).toBe('regular')
  })
  it('takes the place of a "not" on the same value, which would leave nothing to find', () => {
    const next = withConditionValue(search(mine, condition('origin', 'is_not', 'shift')), 'origin', 'shift')
    expect(next.conditions).toEqual([mine, shiftOnly])
  })
  it('changes only the chip that was opened, and keeps its "not"', () => {
    const notLead = condition('mine', 'is_not', 'lead')
    const edited = withEditedCondition(search(mine, notLead), 0, 'lead')
    expect(edited.conditions).toEqual([condition('mine', 'is', 'lead'), notLead])
    expect(withEditedCondition(search(mine, notLead), 1, 'responder').conditions).toEqual([mine, condition('mine', 'is_not', 'responder')])
    expect(withConditionValue(search(notLead), 'mine', 'responder').conditions).toEqual([notLead, mine])
  })
  it('opens a search for people to events', () => {
    expect(withConditionValue({ intent: 'find', entity: 'people', source: 'both' }, 'mine', 'lead').entity).toBe('both')
  })
  it('shows no single choice for several values or a turned-around condition', () => {
    expect(chosenValue(search(condition('vehicle_kind', 'is', 'א', 'ב')), 'vehicle_kind')).toBeUndefined()
    expect(chosenValue(search(condition('origin', 'is_not', 'shift')), 'origin')).toBeUndefined()
  })
})

describe('conditions by role', () => {
  it('a volunteer keeps the rest and is told about ק״מ', () => {
    const { filter, dropped } = filterForRole(search(mine, noKm), 'responder')
    expect(filter.conditions).toEqual([mine])
    expect(dropped.map((d) => d.key)).toEqual(['km'])
  })
  it('a volunteer loses only the ק״מ part of a mixed condition', () => {
    const { filter, dropped } = filterForRole(search(condition('missing', 'is', 'km', 'photos')), 'responder')
    expect(filter.conditions).toEqual([condition('missing', 'is', 'photos')])
    expect(dropped.map((d) => d.key)).toEqual(['km'])
  })
  it('a lead keeps ק״מ, and the given filter is never changed', () => {
    const given = search(noKm, condition('km', 'at_least', '5'))
    expect(filterForRole(given, 'lead')).toMatchObject({ filter: { conditions: given.conditions }, dropped: [] })
    expect(filterForRole(given, 'responder').filter).not.toHaveProperty('conditions')
    expect(given.conditions).toHaveLength(2)
  })
})

describe('expanding to the old site', () => {
  const plain: SmartSearchFilter = { intent: 'find', entity: 'events', source: 'new', road: '6' }
  it('is offered to admins only, on a search old reports can answer', () => {
    expect(canExpandToArchive(plain, 'admin')).toBe(true)
    expect(canExpandToArchive(plain, 'lead')).toBe(false)
    expect(canExpandToArchive(plain, 'responder')).toBe(false)
  })
  it('is not offered once expanded, for people, or with conditions', () => {
    expect(canExpandToArchive({ ...plain, source: 'both' }, 'admin')).toBe(false)
    expect(canExpandToArchive({ ...plain, entity: 'people' }, 'admin')).toBe(false)
    expect(canExpandToArchive({ ...plain, conditions: [mine] }, 'admin')).toBe(false)
  })
  it('a place of damage, written only in old reports, is searched there from the start', async () => {
    const asked: SmartSearchFilter = { ...plain, damage_location: 'גג' }
    const api = {
      interpretQuery: async () => ({ filter: asked, lane: 'ai', logId: Promise.resolve(null) }),
      resolvePeople: async () => [],
    } as unknown as SearchApi
    const vocab = { eventTypes: [], districts: [], vehicleKinds: [] }
    expect((await prepareQuery('פגיעה בגג', { role: 'admin', vocab }, api)).filter).toEqual({ ...asked, source: 'archive' })
    expect((await prepareQuery('פגיעה בגג', { role: 'lead', vocab }, api)).filter).toEqual(plain)
  })
  it('a search for volunteers stays out of the old site, and every part left out is named', () => {
    const { filter, dropped } = filterForRole({ ...search(mine), source: 'new', damage_location: 'גג', volunteer_status: 'active_volunteer' }, 'admin')
    expect(filter).toEqual({ intent: 'find', entity: 'events', source: 'new', volunteer_status: 'active_volunteer' })
    expect(dropped.map((d) => d.key)).toEqual(['damage_location', 'people_conditions'])
  })
  it('choosing the new site alone lets go of the place of damage, and says so', () => {
    const { filter, dropped } = filterForRole({ ...plain, damage_location: 'גג' }, 'admin')
    expect(filter).toEqual(plain)
    expect(dropped.map((d) => d.key)).toEqual(['damage_location'])
  })
  it('the full results open expanded once, only for the text that was expanded', () => {
    handOffExpansion(' גשר ')
    expect(takeExpansion('גשר')).toBe(true)
    expect(takeExpansion('גשר')).toBe(false)
    handOffExpansion('גשר')
    expect(takeExpansion('מחלף')).toBe(false)
  })
  it('a sentence that asks for both sites with a condition says the old one was left out', () => {
    const { filter, dropped } = filterForRole({ ...search(mine), source: 'both' }, 'admin')
    expect(filter).toMatchObject({ source: 'new', conditions: [mine] })
    expect(dropped.map((d) => d.key)).toEqual(['archive'])
  })
})

describe('conditions that cannot be answered together with the rest', () => {
  const droppedFrom = (more: Partial<SmartSearchFilter>) => {
    const { filter, dropped } = filterForRole({ ...search(mine), ...more }, 'admin')
    return { filter, keys: dropped.map((d) => d.key) }
  }
  it('an archive search keeps the archive and says the conditions were left out', () => {
    const { filter, keys } = droppedFrom({ source: 'archive', road: '6' })
    expect(filter).toEqual({ intent: 'find', entity: 'events', source: 'archive', road: '6' })
    expect(keys).toEqual(['archive_conditions'])
  })
  it('a search for volunteers says the event conditions were left out', () => {
    const { filter, keys } = droppedFrom({ volunteer_status: 'active_volunteer' })
    expect(filter).not.toHaveProperty('conditions')
    expect(keys).toEqual(['people_conditions'])
  })
  it('a place of damage, known only to the archive, gives way to the conditions', () => {
    const { filter, keys } = droppedFrom({ damage_location: 'גג' })
    expect(filter.conditions).toEqual([mine])
    expect(filter).not.toHaveProperty('damage_location')
    expect(keys).toEqual(['damage_location'])
  })
})

describe('sections with conditions', () => {
  it('leave the old site out, which has none of these details', () => {
    expect(sectionOrder(search(mine), null)).toEqual(['events'])
    expect(sectionOrder({ ...search(mine), source: 'archive' }, null)).toEqual(['archive'])
  })
})
