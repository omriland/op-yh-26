import { describe, expect, it } from 'vitest'
import { parseBoldSegments, toggleBoldAtSelection } from './personalFileText'

describe('parseBoldSegments', () => {
  it('splits plain, bold, plain in order and drops the markers', () => {
    expect(parseBoldSegments('a **b** c')).toEqual([
      { text: 'a ', bold: false },
      { text: 'b', bold: true },
      { text: ' c', bold: false },
    ])
  })

  it('keeps an unmatched marker as literal text and bolds nothing', () => {
    const segments = parseBoldSegments('start **never closed')
    expect(segments.some((segment) => segment.bold)).toBe(false)
    expect(segments.map((segment) => segment.text).join('')).toBe('start **never closed')
  })

  it('does not interpret markup', () => {
    expect(parseBoldSegments('<b>x</b>')).toEqual([{ text: '<b>x</b>', bold: false }])
  })

  it('returns no text and no bold segment for empty input', () => {
    const segments = parseBoldSegments('')
    expect(segments.some((segment) => segment.bold)).toBe(false)
    expect(segments.map((segment) => segment.text).join('')).toBe('')
    expect(segments.length).toBeLessThanOrEqual(1)
  })

  it('keeps whitespace input as one plain segment', () => {
    expect(parseBoldSegments('   ')).toEqual([{ text: '   ', bold: false }])
  })
})

describe('toggleBoldAtSelection', () => {
  it('wraps the selection in markers and moves the range onto the same words', () => {
    expect(toggleBoldAtSelection('a b c', 2, 3)).toEqual({ text: 'a **b** c', start: 4, end: 5 })
  })

  it('unwraps when applied a second time', () => {
    const wrapped = toggleBoldAtSelection('a b c', 2, 3)
    expect(toggleBoldAtSelection(wrapped.text, wrapped.start, wrapped.end)).toEqual({
      text: 'a b c',
      start: 2,
      end: 3,
    })
  })

  it('inserts an empty pair of markers with the cursor between them for an empty selection', () => {
    expect(toggleBoldAtSelection('ab', 1, 1)).toEqual({ text: 'a****b', start: 3, end: 3 })
  })
})
