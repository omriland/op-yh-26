import { beforeEach, describe, expect, it, vi } from 'vitest'

const invoke = vi.hoisted(() => vi.fn())
vi.mock('./supabase', () => ({ supabase: { functions: { invoke } } }))

import { MAX_POINTS } from '../../supabase/functions/_shared/drivingDistance'
import { fetchRoadKm, MAX_ROAD_POINTS, pointsToMeasure } from './roadDistance'
import { nearbyResponders, pointKey, type MapPin } from './userAddresses'

const shaarHagai = { lat: 31.815, lng: 35.024 }
const beitShemesh = { lat: 31.747, lng: 34.988 }
const modiin = { lat: 31.899, lng: 35.01 }
const haifa = { lat: 32.794, lng: 34.99 }

function pin(userId: string, point: { lat: number; lng: number }, name = 'בית'): MapPin {
  return {
    userId,
    fullName: userId,
    callsign: userId,
    kind: 'home',
    name,
    label: userId,
    formattedAddress: name,
    ...point,
    volunteerStatus: 'active_volunteer',
    availability: 'available',
    availableFrom: null,
  }
}

beforeEach(() => invoke.mockReset())

describe('pointsToMeasure', () => {
  it('sends each address in range once, nearest first, with nothing but coordinates', () => {
    const pins = [pin('a', modiin), pin('b', beitShemesh), pin('c', modiin), pin('d', haifa)]
    expect(pointsToMeasure(pins, shaarHagai, 30)).toEqual([beitShemesh, modiin])
  })

  it('never sends more points than the function accepts', () => {
    expect(MAX_ROAD_POINTS).toBe(MAX_POINTS)
    const many = Array.from({ length: MAX_ROAD_POINTS + 5 }, (_, i) => ({ lat: 31.8 + i / 10_000, lng: 35 }))
    expect(pointsToMeasure(many, shaarHagai, 30)).toHaveLength(MAX_ROAD_POINTS)
  })
})

describe('fetchRoadKm', () => {
  it('matches the answers to the points and leaves out a point with no road', async () => {
    invoke.mockResolvedValue({ data: { km: [20.8, null] }, error: null })
    const roadKm = await fetchRoadKm(shaarHagai, [beitShemesh, modiin])
    expect([...roadKm]).toEqual([[pointKey(beitShemesh), 20.8]])
  })

  it('does not call the server when nobody is in range', async () => {
    expect((await fetchRoadKm(shaarHagai, [])).size).toBe(0)
    expect(invoke).not.toHaveBeenCalled()
  })

  it('throws on a server error and on an answer that does not fit the points', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('502') })
    await expect(fetchRoadKm(shaarHagai, [modiin])).rejects.toThrow('502')
    invoke.mockResolvedValue({ data: { km: [1, 2] }, error: null })
    await expect(fetchRoadKm(shaarHagai, [modiin])).rejects.toThrow()
  })
})

describe('nearbyResponders with road distances', () => {
  const roadKm = new Map([
    [pointKey(beitShemesh), 20.8],
    [pointKey(modiin), 14],
  ])

  it('sorts by the drive, not by the straight line', () => {
    const pins = [pin('beit-shemesh', beitShemesh), pin('modiin', modiin)]
    expect(nearbyResponders(pins, shaarHagai, 30).map((row) => row.userId)).toEqual(['beit-shemesh', 'modiin'])
    const byRoad = nearbyResponders(pins, shaarHagai, 30, roadKm)
    expect(byRoad.map((row) => [row.userId, row.km, row.isRoadKm])).toEqual([
      ['modiin', 14, true],
      ['beit-shemesh', 20.8, true],
    ])
  })

  it('picks the address with the shorter drive for a person with two', () => {
    const pins = [pin('a', beitShemesh, 'בית'), pin('a', modiin, 'עבודה')]
    expect(nearbyResponders(pins, shaarHagai, 30, roadKm)[0]).toMatchObject({ name: 'עבודה', km: 14 })
  })

  it('keeps the straight line, marked as such, where there is no road distance', () => {
    const [row] = nearbyResponders([pin('a', beitShemesh)], shaarHagai, 30, new Map())
    expect(row?.isRoadKm).toBe(false)
    expect(row?.km).toBeCloseTo(8.3, 1)
  })

  it('lists people without a road distance after those who have one', () => {
    const pins = [pin('beit-shemesh', beitShemesh), pin('modiin', modiin)]
    const rows = nearbyResponders(pins, shaarHagai, 30, new Map([[pointKey(modiin), 14]]))
    expect(rows.map((row) => row.userId)).toEqual(['modiin', 'beit-shemesh'])
  })

  it('prefers a known drive over a shorter straight line of the same person', () => {
    const pins = [pin('a', beitShemesh, 'בית'), pin('a', modiin, 'עבודה')]
    const [row] = nearbyResponders(pins, shaarHagai, 30, new Map([[pointKey(modiin), 14]]))
    expect(row).toMatchObject({ name: 'עבודה', km: 14, isRoadKm: true })
  })
})
