import { describe, expect, it } from 'vitest'
import type { UnitContact } from './contacts'
import { filterVolunteersForPersonalFiles } from './personalFilesList'

const contact = (id: string, full_name: string, callsign: string): UnitContact => ({
  id,
  full_name,
  callsign,
  phone: null,
  email: `${id}@example.com`,
})

const dana = contact('1', 'דנה כהן', 'D12')
const yossi = contact('2', 'יוסי לוי', 'D1')
const avi = contact('3', 'Avi Cohen', 'a7')
const noCallsign = contact('4', 'רונית ברק', '')
const all = [dana, yossi, avi, noCallsign]

const ids = (list: readonly UnitContact[]) => list.map((c) => c.id)

describe('filterVolunteersForPersonalFiles', () => {
  it('returns everyone, in the same order, for an empty query', () => {
    expect(ids(filterVolunteersForPersonalFiles(all, ''))).toEqual(['1', '2', '3', '4'])
  })

  it('treats a query of only spaces as empty', () => {
    expect(ids(filterVolunteersForPersonalFiles(all, '   '))).toEqual(['1', '2', '3', '4'])
  })

  it('matches Hebrew text inside the full name', () => {
    expect(ids(filterVolunteersForPersonalFiles(all, 'כהן'))).toEqual(['1'])
    expect(ids(filterVolunteersForPersonalFiles(all, 'לוי'))).toEqual(['2'])
  })

  it('matches part of a name, not only the start', () => {
    expect(ids(filterVolunteersForPersonalFiles(all, 'ונית'))).toEqual(['4'])
  })

  it('ignores case for Latin names', () => {
    expect(ids(filterVolunteersForPersonalFiles(all, 'AVI'))).toEqual(['3'])
    expect(ids(filterVolunteersForPersonalFiles(all, 'cOhEn'))).toEqual(['3'])
  })

  it('trims spaces around the query', () => {
    expect(ids(filterVolunteersForPersonalFiles(all, '  דנה  '))).toEqual(['1'])
  })

  it('matches a callsign exactly, ignoring case', () => {
    expect(ids(filterVolunteersForPersonalFiles(all, 'A7'))).toEqual(['3'])
  })

  it('matches a callsign by prefix', () => {
    expect(ids(filterVolunteersForPersonalFiles(all, 'D'))).toEqual(['1', '2'])
    expect(ids(filterVolunteersForPersonalFiles(all, 'd1'))).toEqual(['1', '2'])
  })

  it('does not match a callsign by a middle or end fragment', () => {
    expect(ids(filterVolunteersForPersonalFiles(all, '12'))).toEqual([])
  })

  it('returns an empty list when nothing matches', () => {
    expect(filterVolunteersForPersonalFiles(all, 'zzz')).toEqual([])
  })

  it('finds a volunteer with no callsign by name, and keeps the input unchanged', () => {
    const copy = [...all]
    expect(ids(filterVolunteersForPersonalFiles(all, 'ברק'))).toEqual(['4'])
    expect(all).toEqual(copy)
    expect(ids(filterVolunteersForPersonalFiles(all, '  d1 '))).toEqual(['1', '2'])
  })

  it('returns an empty list for no volunteers', () => {
    expect(filterVolunteersForPersonalFiles([], 'דנה')).toEqual([])
  })
})
