import { describe, expect, it, vi } from 'vitest'
import type { SmartSearchFilter } from '../../../supabase/functions/_shared/smartSearchFilter'
import type { PersonHit } from '../smartSearchApi'
import {
  editPreparedQuery,
  handOffPrepared,
  prepareQuery,
  takePrepared,
  type PreparedQuery,
  type SearchApi,
} from './prepareQuery'

const base: SmartSearchFilter = { intent: 'find', entity: 'events', source: 'both' }
const person = (id: string, full_name: string): PersonHit => ({ id, full_name, callsign: id, volunteer_status: null })
const dani = [person('1', 'דני כהן'), person('2', 'דני לוי')]
const yossi = [person('3', 'יוסי ברק'), person('4', 'יוסי לוי')]
const prepared: PreparedQuery = {
  query: 'האירועים של דני',
  interpretation: { filter: { ...base, person: 'דני' }, lane: 'ai', logId: Promise.resolve(null) },
  filter: { ...base, person: 'דני', person_ids: ['1', '2'] },
  ambiguity: { name: 'דני', candidates: dani },
  dropped: [],
}

describe('editPreparedQuery', () => {
  it('forgets the choice between people when the person is removed', async () => {
    const edited = await editPreparedQuery(prepared, base, 'admin', { resolvePeople: vi.fn() })
    expect(edited.ambiguity).toBeNull()
  })
  it('matches a newly typed name to people and offers the new choice', async () => {
    const resolvePeople = vi.fn(async () => yossi)
    const edited = await editPreparedQuery(prepared, { ...base, person: 'יוסי' }, 'admin', { resolvePeople })
    expect(resolvePeople).toHaveBeenCalledWith('יוסי', 'admin')
    expect(edited.ambiguity).toEqual({ name: 'יוסי', candidates: yossi })
    expect(edited.filter.person_ids).toEqual(['3', '4'])
  })
  it('keeps the choice open after one person is picked, without a new lookup', async () => {
    const resolvePeople = vi.fn()
    const edited = await editPreparedQuery(prepared, { ...prepared.filter, person_ids: ['1'] }, 'admin', { resolvePeople })
    expect(resolvePeople).not.toHaveBeenCalled()
    expect(edited.ambiguity).toEqual(prepared.ambiguity)
  })
})

describe('prepareQuery', () => {
  it('drops what a responder may not use before it looks people up', async () => {
    const filter: SmartSearchFilter = { ...base, person: 'דני', volunteer_status: 'phone_training' }
    const api = {
      interpretQuery: async () => ({ filter, lane: 'ai', logId: Promise.resolve(null) }),
      resolvePeople: vi.fn(async () => dani),
    } as unknown as SearchApi
    const result = await prepareQuery('q', { role: 'responder', vocab: { eventTypes: [], districts: [] } }, api)
    expect(api.resolvePeople).toHaveBeenCalledWith('דני', 'responder')
    expect(result.filter).not.toHaveProperty('volunteer_status')
    expect(result.filter.source).toBe('new')
    expect(result.dropped.map((item) => item.key)).toEqual(['volunteer_status'])
  })
})

describe('the hand-off from the window to the results page', () => {
  it('gives the parsed sentence once, and only for the same words', () => {
    handOffPrepared(prepared)
    expect(takePrepared(prepared.query)).toBe(prepared)
    expect(takePrepared(prepared.query)).toBeNull()
    handOffPrepared(prepared)
    expect(takePrepared('other words')).toBeNull()
  })
})
