import { describe, expect, it } from 'vitest'
import { mapNote, newMapNotes } from './mapNotes'
import type { MapCoverage } from './mapNotes'

const covers = (onMap: number, total: number, label = 'אירועים'): MapCoverage => ({ label, onMap, total })

describe('what is said about the events of a map', () => {
  it.each([
    [30, 45, 'מציג רק 30 מתוך 45 אירועים, כי ל-15 אין נ.צ.'],
    [1200, 1201, 'מציג רק 1,200 מתוך 1,201 אירועים, כי לאירוע אחד אין נ.צ.'],
    [1, 3, 'מציג רק אירוע אחד מתוך 3, כי ל-2 אין נ.צ.'],
    [0, 45, 'אי אפשר להציג מפה, כי לאף אחד מ-45 האירועים שביקשת אין נ.צ.'],
    [0, 1, 'אי אפשר להציג מפה, כי לאירוע שביקשת אין נ.צ.'],
    [45, 45, 'כל 45 האירועים על המפה.'],
    [1, 1, 'אירוע אחד על המפה.'],
    [0, 0, 'אין אירועים להציג על המפה.'],
  ])('%i of %i', (onMap, total, said) => {
    expect(mapNote(covers(onMap, total))).toBe(said)
  })
})

describe('what is said in the chat', () => {
  it('says nothing when every event is on the map, or when there is no map', () => {
    expect(newMapNotes([covers(45, 45)], [])).toEqual([])
    expect(newMapNotes([], [])).toEqual([])
  })
  it('names each map when there are two, and leaves out the full one', () => {
    expect(newMapNotes([covers(4, 9, 'צפון'), covers(5, 5, 'מרכז'), covers(0, 2, 'דרום')], [])).toEqual([
      '„צפון”: מציג רק 4 מתוך 9 אירועים, כי ל-5 אין נ.צ.',
      '„דרום”: אי אפשר להציג מפה, כי לאף אחד מ-2 האירועים שביקשת אין נ.צ.',
    ])
  })
  it('does not repeat itself when a change left the map as it was, and speaks again when the events changed', () => {
    const before = [covers(30, 45)]
    expect(newMapNotes([covers(30, 45)], before)).toEqual([])
    expect(newMapNotes([covers(29, 45)], before)).toEqual(['מציג רק 29 מתוך 45 אירועים, כי ל-16 אין נ.צ.'])
    expect(newMapNotes([covers(30, 46)], before)).toEqual(['מציג רק 30 מתוך 46 אירועים, כי ל-16 אין נ.צ.'])
  })
  it('tells about a new map also when its numbers are those of the map before it', () => {
    expect(newMapNotes([covers(30, 45, 'צפון'), covers(30, 45, 'דרום')], [covers(30, 45, 'צפון')])).toEqual(['„דרום”: מציג רק 30 מתוך 45 אירועים, כי ל-15 אין נ.צ.'])
  })
  it('tells only about the map that is new', () => {
    expect(newMapNotes([covers(30, 45, 'צפון'), covers(1, 4, 'דרום')], [covers(30, 45, 'צפון')])).toEqual(['„דרום”: מציג רק אירוע אחד מתוך 4, כי ל-3 אין נ.צ.'])
  })
})
