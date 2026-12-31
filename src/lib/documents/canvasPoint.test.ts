import { describe, expect, it } from 'vitest'
import { canvasPoint } from './canvasPoint'

// A 600x200 canvas shown at half size, 10px from the left and 20px from the top, with a 1px border.
const HALF_SIZE_CANVAS = {
  width: 600,
  height: 200,
  clientWidth: 300,
  clientHeight: 100,
  clientLeft: 1,
  clientTop: 1,
  getBoundingClientRect: () => ({ left: 10, top: 20 }),
}

describe('canvasPoint', () => {
  it('puts the inner top-left corner at the origin', () => {
    expect(canvasPoint({ clientX: 11, clientY: 21 }, HALF_SIZE_CANVAS)).toEqual({ x: 0, y: 0 })
  })

  it('scales screen pixels up to canvas pixels', () => {
    expect(canvasPoint({ clientX: 161, clientY: 71 }, HALF_SIZE_CANVAS)).toEqual({ x: 300, y: 100 })
  })
})
