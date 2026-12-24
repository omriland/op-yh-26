import { describe, expect, it } from 'vitest'
import type { EventListItem } from '../events'
import { eventsForRole, searchEventStamp } from './searchEvents'

const today = '2026-12-24'
const released = {
  id: 'released',
  origin: 'manual',
  event_date: '2026-12-20',
  police_event_id: '9001',
  patrol_callsign: '900',
  event_type: { name: 'תאונה' },
  road: { name: 'כביש 6' },
  status: 'in_progress',
  is_cancelled: false,
  responders: [],
} as unknown as EventListItem
const noNumber = { ...released, id: 'no-number', police_event_id: null } as EventListItem
const futureShift = {
  ...released,
  id: 'future-shift',
  origin: 'shift',
  police_event_id: null,
  shift: { shift_date: '2026-12-25' },
} as unknown as EventListItem
const todayShift = { ...futureShift, id: 'today-shift', shift: { shift_date: today } } as unknown as EventListItem
const all = [released, noNumber, futureShift, todayShift]
const ids = (events: EventListItem[]) => events.map((event) => event.id)

describe('eventsForRole', () => {
  it('hides from a responder what their own list hides: unreleased events and shifts that have not come', () => {
    expect(ids(eventsForRole(all, 'responder', today))).toEqual(['released', 'today-shift'])
  })
  it('keeps every event for a lead and an admin', () => {
    expect(ids(eventsForRole(all, 'lead', today))).toEqual(ids(all))
    expect(ids(eventsForRole(all, 'admin', today))).toEqual(ids(all))
  })
})

describe('searchEventStamp', () => {
  it('shows a cancelled event as cancelled, not as its documentation status', () => {
    const open = searchEventStamp(released, 'someone')
    const cancelled = searchEventStamp({ ...released, is_cancelled: true } as EventListItem, 'someone')
    expect(cancelled.label).toContain('בוטל')
    expect(open.label).not.toContain('בוטל')
  })
})
