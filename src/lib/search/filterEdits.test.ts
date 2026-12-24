import { describe, expect, it } from 'vitest'
import type { SmartSearchFilter } from '../../../supabase/functions/_shared/smartSearchFilter'
import { describesEvents, roadFromInput, withEventDetail } from './filterEdits'

const base: SmartSearchFilter = { intent: 'find', entity: 'both', source: 'both' }

describe('filter edits', () => {
  it('opens a people-only search to events when an event detail is added', () => {
    const edited = withEventDetail({ ...base, entity: 'people', person: 'דני' }, { road: '6' })
    expect(edited).toEqual({ ...base, entity: 'both', person: 'דני', road: '6' })
  })
  it('keeps a search for events alone as it is', () => {
    expect(withEventDetail({ ...base, entity: 'events' }, { road: '6' }).entity).toBe('events')
  })
  it('knows which filters describe events', () => {
    expect(describesEvents({ ...base, road: '6' })).toBe(true)
    expect(describesEvents({ ...base, damaged: true })).toBe(true)
    expect(describesEvents({ ...base, source: 'archive' })).toBe(true)
    expect(describesEvents(base)).toBe(false)
    expect(describesEvents({ ...base, person: 'דני', volunteer_status: 'phone_training' })).toBe(false)
  })
  it.each([
    ['כביש 6', '6'],
    [' כביש6 ', '6'],
    ['531', '531'],
    ['כביש החוף', 'החוף'],
    ['כבישון', 'כבישון'],
  ])('reads the road %s as %s', (typed, road) => {
    expect(roadFromInput(typed)).toBe(road)
  })
})
