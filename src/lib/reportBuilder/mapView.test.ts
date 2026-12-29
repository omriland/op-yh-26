import { describe, expect, it } from 'vitest'
import { MARK_GAP, MAX_ZOOM, MIN_ZOOM, fitView, imageSize, marksOn, movedView } from './mapView'
import type { MapPoint } from './mapView'

const HAIFA = { lat: 32.8, lng: 35 }
const EILAT = { lat: 29.55, lng: 34.95 }
const SCREEN = { width: 600, height: 400 }
const points = (...places: { lat: number; lng: number }[]): MapPoint[] => places.map((point, place) => ({ ...point, place }))

describe('fitView', () => {
  it.each([['a wide screen', { width: 1100, height: 420 }], ['a phone', { width: 320, height: 320 }], ['a very wide map', { width: 1900, height: 420 }], ['a low one', { width: 1300, height: 200 }]])('shows every point, away from the edges, on %s', (_, size) => {
    const both = points(HAIFA, EILAT)
    const marks = marksOn(both, fitView(both, size), size)
    expect(marks.flatMap((mark) => mark.places).sort()).toEqual([0, 1])
    for (const { x, y } of marks) {
      expect(x).toBeGreaterThan(2)
      expect(x).toBeLessThan(98)
      expect(y).toBeGreaterThan(2)
      expect(y).toBeLessThan(98)
    }
  })
  it('is as close as it can be: one step closer puts a point over the edge or beside it', () => {
    const both = points(HAIFA, EILAT)
    const view = fitView(both, SCREEN)
    const closer = { ...view, zoom: view.zoom + 1 }
    const wellInside = marksOn(both, closer, SCREEN).filter(({ y }) => y >= 7.5 && y <= 92.5)
    expect(wellInside.length).toBeLessThan(2)
  })
  it('puts a single point in the middle, with its surroundings', () => {
    const view = fitView(points(HAIFA), SCREEN)
    expect(marksOn(points(HAIFA), view, SCREEN)).toEqual([{ x: 50, y: 50, places: [0] }])
    expect(view.zoom).toBeLessThan(MAX_ZOOM)
  })
})

describe('marksOn', () => {
  it('puts north above south and east right of west', () => {
    const three = points(HAIFA, { lat: 32.1, lng: 34.8 }, { lat: 31.25, lng: 35.2 })
    const view = fitView(three, SCREEN)
    const at = (place: number) => marksOn(three, view, SCREEN).find((mark) => mark.places.includes(place))!
    expect(at(0).y).toBeLessThan(at(1).y)
    expect(at(1).y).toBeLessThan(at(2).y)
    expect(at(1).x).toBeLessThan(at(0).x)
    expect(at(0).x).toBeLessThan(at(2).x)
  })
  it('agrees with the scale of Google’s map: at zoom 0 the world is 256 pixels wide', () => {
    const view = { lat: 0, lng: 0, zoom: 1 }
    const [mark] = marksOn(points({ lat: 0, lng: 90 }), view, { width: 512, height: 512 })
    // A quarter of a world of 512 pixels, right of the middle.
    expect(mark).toEqual({ x: 75, y: 50, places: [0] })
  })
  it('counts every point in exactly one mark, and joins those that would cover each other', () => {
    const crowd = points(...Array.from({ length: 300 }, (_, n) => ({ lat: 32 + (n % 20) / 100, lng: 34.8 + Math.floor(n / 20) / 100 })))
    const view = { lat: 32.1, lng: 34.87, zoom: 9 }
    const marks = marksOn(crowd, view, SCREEN)
    expect(marks.flatMap((mark) => mark.places).sort((a, b) => a - b)).toEqual(crowd.map(({ place }) => place))
    const distances = marks.flatMap((one, at) => marks.slice(at + 1).map((other) => Math.hypot((one.x - other.x) * 6, (one.y - other.y) * 4)))
    expect(marks.length).toBeGreaterThan(3)
    expect(Math.min(...distances)).toBeGreaterThanOrEqual(MARK_GAP)
  })
  it('stretches the places of the marks with the picture, on a map wider than Google allows', () => {
    const [mark] = marksOn(points({ lat: 0, lng: 45 }), { lat: 0, lng: 0, zoom: 1 }, { width: 1280, height: 400 })
    // 45 degrees are 64 pixels of a world of 512, and the picture is drawn twice as large: 128 of 1280.
    expect(mark).toEqual({ x: 60, y: 50, places: [0] })
  })
  it('joins two events at the same address at every zoom, and parts two streets when close', () => {
    const same = points(HAIFA, HAIFA)
    expect(marksOn(same, { ...HAIFA, zoom: MAX_ZOOM }, SCREEN)).toEqual([{ x: 50, y: 50, places: [0, 1] }])
    const streets = points(HAIFA, { lat: 32.802, lng: 35.002 })
    expect(marksOn(streets, { ...HAIFA, zoom: 9 }, SCREEN)).toHaveLength(1)
    expect(marksOn(streets, { ...HAIFA, zoom: 16 }, SCREEN)).toHaveLength(2)
  })
  it('leaves out what is outside the view', () => {
    expect(marksOn(points(HAIFA, EILAT), { ...HAIFA, zoom: 12 }, SCREEN).flatMap((mark) => mark.places)).toEqual([0])
  })
})

describe('movedView', () => {
  const view = { ...HAIFA, zoom: 10 }
  it('follows the hand: a point dragged right and down is found there', () => {
    const [mark] = marksOn(points(HAIFA), movedView(view, { panX: 60, panY: 40 }, SCREEN), SCREEN)
    expect(mark.x).toBeCloseTo(60, 5)
    expect(mark.y).toBeCloseTo(60, 5)
  })
  it('zooms around the middle, and stops at both ends', () => {
    expect(movedView(view, { zoomBy: 1 }, SCREEN)).toEqual({ ...view, zoom: 11 })
    expect(movedView({ ...view, zoom: MAX_ZOOM }, { zoomBy: 1 }, SCREEN).zoom).toBe(MAX_ZOOM)
    expect(movedView({ ...view, zoom: MIN_ZOOM }, { zoomBy: -1 }, SCREEN).zoom).toBe(MIN_ZOOM)
  })
  it.each([[Number.NaN], [Infinity], ['5']])('ignores a move of %s, which the page’s own code may send', (wrong) => {
    expect(movedView(view, { panX: wrong as number, panY: wrong as number, zoomBy: wrong as number }, SCREEN)).toEqual(view)
  })
})

describe('imageSize', () => {
  it('is the size on the screen when Google allows it', () => {
    expect(imageSize({ width: 340, height: 300 })).toEqual({ width: 340, height: 300, stretch: 1 })
  })
  it('keeps the shape of a wider map within 640, so a mark stays on its street', () => {
    const { width, height, stretch } = imageSize({ width: 1280, height: 400 })
    expect({ width, height, stretch }).toEqual({ width: 640, height: 200, stretch: 2 })
    expect(imageSize({ width: 400, height: 1280 })).toEqual({ width: 200, height: 640, stretch: 2 })
  })
})
