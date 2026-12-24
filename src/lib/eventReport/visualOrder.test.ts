import { describe, expect, it } from 'vitest'
import { visualOrder } from './visualOrder'

/** Hebrew letters as they sit on paper, read from the left edge. */
const fromTheLeft = (hebrew: string) => [...hebrew].reverse().join('')

describe('visualOrder', () => {
  it('puts the first Hebrew letter last, at the right edge', () => {
    expect(visualOrder('אבג')).toBe('\u05d2\u05d1\u05d0')
  })

  it('puts a number after the Hebrew on its left, digits unchanged', () => {
    expect(visualOrder('דוח אירוע 48213')).toBe(`48213 ${fromTheLeft('דוח אירוע')}`)
  })

  it.each(['12-345-67', '22:35', '20.12.2026', '48,210', 'BMW i3'])(
    'keeps %s readable inside Hebrew',
    (value) => {
      expect(visualOrder(`לפני ${value} אחרי`)).toBe(
        `${fromTheLeft('אחרי')} ${value} ${fromTheLeft('לפני')}`,
      )
    },
  )

  it('orders two numbers and an overnight end the Hebrew way', () => {
    expect(visualOrder('07:00 עד 15:00')).toBe(`15:00 ${fromTheLeft('עד')} 07:00`)
    expect(visualOrder('00:30 (+1)')).toBe('(+1) 00:30')
  })

  it('keeps brackets closed around their text', () => {
    expect(visualOrder('ישראל (100)')).toBe(`(100) ${fromTheLeft('ישראל')}`)
  })

  it('accepts empty text', () => {
    expect(visualOrder('')).toBe('')
  })
})
