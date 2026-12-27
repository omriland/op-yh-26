import { describe, expect, it } from 'vitest'
import {
  createRequestQueue,
  kilometresFromTable,
  MAX_POINTS,
  MAX_QUEUE_WAIT_MS,
  osrmTableUrl,
  parseDistanceRequest,
  POINTS_PER_TABLE,
  REQUEST_GAP_MS,
  splitIntoTables,
} from '../../supabase/functions/_shared/drivingDistance'

const latrun = { lat: 31.838, lng: 34.981 }
const modiin = { lat: 31.899, lng: 35.01 }
const ramla = { lat: 31.929, lng: 34.867 }

describe('parseDistanceRequest', () => {
  it('keeps coordinates only and drops anything else that was sent', () => {
    expect(
      parseDistanceRequest({ origin: latrun, points: [{ ...modiin, fullName: 'דנה כהן' }] }),
    ).toEqual({ origin: latrun, points: [modiin] })
  })

  it.each([
    ['no body', null],
    ['no origin', { points: [modiin] }],
    ['no points', { origin: latrun, points: [] }],
    ['points that are not a list', { origin: latrun, points: 'x' }],
    ['text coordinates', { origin: { lat: '31.8', lng: '34.9' }, points: [modiin] }],
    ['a point outside the service area', { origin: latrun, points: [{ lat: 48.85, lng: 2.35 }] }],
    ['too many points', { origin: latrun, points: Array(MAX_POINTS + 1).fill(modiin) }],
  ])('refuses %s', (_case, body) => {
    expect(parseDistanceRequest(body)).toBeNull()
  })
})

describe('splitIntoTables', () => {
  it('keeps every point, in order, with no table over the limit', () => {
    const points = Array.from({ length: POINTS_PER_TABLE + 1 }, (_, i) => ({ lat: 31 + i / 1000, lng: 35 }))
    const tables = splitIntoTables(points)
    expect(tables.map((table) => table.length)).toEqual([POINTS_PER_TABLE, 1])
    expect(tables.flat()).toEqual(points)
  })
})

describe('osrmTableUrl', () => {
  it('writes longitude first and asks for the drive from the points to the origin', () => {
    expect(osrmTableUrl(latrun, [modiin, ramla])).toBe(
      'https://router.project-osrm.org/table/v1/driving/34.981,31.838;35.01,31.899;34.867,31.929' +
        '?sources=1;2&destinations=0&annotations=distance',
    )
  })
})

describe('kilometresFromTable', () => {
  it('turns metres into kilometres and keeps a missing road as null', () => {
    expect(kilometresFromTable({ code: 'Ok', distances: [[10600], [null]] }, 2)).toEqual([10.6, null])
  })

  it('keeps a distance of zero', () => {
    expect(kilometresFromTable({ code: 'Ok', distances: [[0]] }, 1)).toEqual([0])
  })

  it('refuses an error answer and a list of the wrong length', () => {
    expect(kilometresFromTable({ code: 'TooBig' }, 1)).toBeNull()
    expect(kilometresFromTable({ code: 'Ok', distances: [[1]] }, 2)).toBeNull()
  })
})

describe('createRequestQueue', () => {
  it('spaces requests that arrive together and lets a later one through at once', () => {
    const queue = createRequestQueue()
    expect(queue.reserve(50_000)).toBe(0)
    expect(queue.reserve(50_000)).toBe(REQUEST_GAP_MS)
    expect(queue.reserve(50_000 + 10 * REQUEST_GAP_MS)).toBe(0)
  })

  it('refuses when the wait is too long, and a refusal does not lengthen the queue', () => {
    const queue = createRequestQueue()
    const allowed = Math.floor(MAX_QUEUE_WAIT_MS / REQUEST_GAP_MS) + 1
    for (let i = 0; i < allowed; i += 1) expect(queue.reserve(0)).not.toBeNull()
    expect(queue.reserve(0)).toBeNull()
    expect(queue.reserve(allowed * REQUEST_GAP_MS)).toBe(0)
  })
})
