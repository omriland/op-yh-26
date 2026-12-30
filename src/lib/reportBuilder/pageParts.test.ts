import { describe, expect, it, vi } from 'vitest'
import type { ResolvedQuery } from '../../../supabase/functions/_shared/reportQueries'
import type { MapCoverage } from './mapNotes'
import type { ReportRecord } from './pageData'
import { createPageParts } from './pageParts'
import type { GalleryAnswer, MapAnswer, PartReaders } from './pageParts'

const query = (id: string, rows: ResolvedQuery['rows'], more: Partial<ResolvedQuery> = {}): ResolvedQuery => ({
  id, label: id, rows, columns: ['date'], from: '2026-12-01', to: '2026-12-28', filters: [{ field: 'road', op: 'is', values: ['6'] }], ...more,
})
const event = (n: number): ReportRecord => ({ id: `e${n}`, event_id: `e${n}`, date: '2026-12-03', type: 'חילוץ', road: '6', location: `מחלף ${n}` })
const photo = (n: number, kind = 'photo'): ReportRecord => ({ id: `m${n}`, event_id: `e${n}`, date: '2026-12-03', type: 'חילוץ', road: '6', kind })
const many = <T,>(count: number, make: (n: number) => T) => Array.from({ length: count }, (_, n) => make(n))

function setUp(records: ReportRecord[], more: Partial<PartReaders> = {}, onMapsRead?: (maps: MapCoverage[]) => void) {
  const readers: PartReaders = {
    readRecords: vi.fn(async (_query, _source, count?: number) => ({ total: records.length, records: records.slice(0, count) })),
    readPoints: vi.fn(async (ids: string[]) => new Map(ids.map((id, n) => [id, { lat: 31 + n / 10, lng: 34.8 }]))),
    readMapImage: vi.fn(async () => 'data:image/png;base64,MAP'),
    readPhotos: vi.fn(async (ids: string[]) => new Map(ids.map((id) => [id, `data:image/jpeg;base64,${id}`]))),
    ...more,
  }
  return { readers, parts: createPageParts([query('places', 'events'), query('pics', 'media'), query('few', 'media', { limit: 5 }), query('south', 'events', { label: 'דרום' }), query('sum', undefined, { measures: ['events'] })], readers, onMapsRead) }
}
const MAP = { kind: 'map', query: 'places', chart: 0, width: 600, height: 400 } as const
const GALLERY = { kind: 'gallery', query: 'pics', chart: 1, count: 12 } as const
const placesOf = ({ marks }: MapAnswer) => marks.flatMap((mark) => mark.places).sort((a, b) => a - b)

describe('the map', () => {
  it('says how many events have no point, and draws all the others', async () => {
    const { parts } = setUp(many(10, event), { readPoints: async () => new Map([['e2', { lat: 32, lng: 34.8 }], ['e7', { lat: 31, lng: 35 }]]) })
    const map = (await parts.answer(MAP)) as MapAnswer
    expect(map).toMatchObject({ total: 10, onMap: 2, image: 'data:image/png;base64,MAP' })
    expect(placesOf(map)).toEqual([2, 7])
  })
  it('counts every event of the query, also past the 500 rows of a list on the page', async () => {
    const { parts, readers } = setUp(many(1200, event), { readPoints: async (ids) => new Map(ids.map((id) => [id, { lat: 32, lng: 34.8 }])) })
    expect(await parts.answer(MAP)).toMatchObject({ total: 1200, onMap: 1200 })
    // The whole query goes to the database, with the dates and filters of the report.
    expect(readers.readRecords).toHaveBeenCalledWith(query('places', 'events'), 'events')
  })
  it('shows no map at all when no event has a point, and still says how many there are', async () => {
    const { parts, readers } = setUp(many(3, event), { readPoints: async () => new Map() })
    expect(await parts.answer(MAP)).toMatchObject({ total: 3, onMap: 0, marks: [], image: null, note: 'אי אפשר להציג מפה, כי לאף אחד מ-3 האירועים שביקשת אין נ.צ.' })
    expect(readers.readMapImage).not.toHaveBeenCalled()
  })
  it('writes on the page how many events are missing and why, and also that the picture did not arrive', async () => {
    const readPoints = async () => new Map([['e2', { lat: 32, lng: 34.8 }]])
    expect(await setUp(many(3, event), { readPoints }).parts.answer(MAP)).toMatchObject({ note: 'מציג רק אירוע אחד מתוך 3, כי ל-2 אין נ.צ.' })
    const { parts } = setUp(many(3, event), { readMapImage: async () => null })
    expect(await parts.answer(MAP)).toMatchObject({ note: 'כל 3 האירועים על המפה. תמונת המפה לא נטענה, והנקודות במקומה.' })
  })
  it('tells the app about every map that was read, in the order of the report, and not again on a zoom', async () => {
    const told = vi.fn()
    const readPoints = async () => new Map([['e2', { lat: 32, lng: 34.8 }]])
    const { parts } = setUp(many(3, event), { readPoints }, told)
    const south = { label: 'דרום', total: 3, onMap: 1 }
    const places = { label: 'places', total: 3, onMap: 1 }
    await parts.answer({ ...MAP, query: 'south' })
    await parts.answer(MAP)
    await parts.answer({ ...MAP, change: { zoomBy: 1 } })
    expect(told.mock.calls).toEqual([[[south]], [[places, south]]])
  })
  it('tells the app nothing about a map that could not be read', async () => {
    const told = vi.fn()
    const { parts } = setUp(many(3, event), { readPoints: async () => { throw new Error('x') } }, told)
    await parts.answer(MAP)
    expect(told).not.toHaveBeenCalled()
  })
  it('draws the points also when the picture of the map does not arrive', async () => {
    const { parts } = setUp(many(3, event), { readMapImage: async () => null })
    const map = (await parts.answer(MAP)) as MapAnswer
    expect(map.image).toBeNull()
    expect(placesOf(map)).toEqual([0, 1, 2])
  })
  it('tries again for a picture that did not arrive', async () => {
    const readMapImage = vi.fn().mockResolvedValueOnce(null).mockResolvedValue('data:image/png;base64,MAP')
    const { parts } = setUp(many(3, event), { readMapImage })
    expect(await parts.answer(MAP)).toMatchObject({ image: null })
    expect(await parts.answer(MAP)).toMatchObject({ image: 'data:image/png;base64,MAP' })
  })
  it('names a single event, and counts a crowd', async () => {
    const { parts } = setUp([event(1)])
    expect(((await parts.answer(MAP)) as MapAnswer).marks[0].label).toBe('03.12.2026, חילוץ, 6, מחלף 1')
    const crowd = setUp(many(4, event), { readPoints: async (ids) => new Map(ids.map((id) => [id, { lat: 32, lng: 34.8 }])) })
    expect(((await crowd.parts.answer(MAP)) as MapAnswer).marks[0].label).toBe('4 אירועים')
  })
  it('zooms without reading the events again, and says when there is no closer or no farther', async () => {
    const { parts, readers } = setUp(many(3, event))
    const first = (await parts.answer(MAP)) as MapAnswer
    expect(first).toMatchObject({ isMoved: false, canZoomIn: true })
    let last = first
    for (let step = 0; step < 18; step++) last = (await parts.answer({ ...MAP, change: { zoomBy: 1 } })) as MapAnswer
    expect(last).toMatchObject({ isMoved: true, canZoomIn: false, canZoomOut: true, total: 3, onMap: 3 })
    expect(placesOf(last).length).toBeLessThan(3)
    expect(await parts.answer({ ...MAP, change: { isWhole: true } })).toEqual(first)
    expect(readers.readRecords).toHaveBeenCalledTimes(1)
    expect(readers.readPoints).toHaveBeenCalledTimes(1)
  })
  it('gives the printed page the view that is on the screen, for each map its own', async () => {
    const { parts } = setUp(many(3, event))
    const onScreen = await parts.answer({ ...MAP, change: { zoomBy: 2 } })
    expect(await parts.answer(MAP)).toEqual(onScreen)
    expect(await parts.answer({ ...MAP, chart: 5 })).toMatchObject({ isMoved: false })
  })
  it('asks for the picture of the very view the marks stand on', async () => {
    const { parts, readers } = setUp([event(1)])
    await parts.answer({ ...MAP, width: 1280, change: { zoomBy: -2 } })
    const [view, size] = vi.mocked(readers.readMapImage).mock.calls[0]
    expect(view).toMatchObject({ lat: expect.closeTo(31, 6), lng: expect.closeTo(34.8, 6) })
    expect(size).toEqual({ width: 640, height: 200, stretch: 2 })
    // On paper, which is narrower, it is the same place just as close.
    expect(await parts.answer({ ...MAP, width: 703 })).toMatchObject({ isMoved: true })
    expect(vi.mocked(readers.readMapImage).mock.calls[1][0]).toEqual(view)
  })
  it('starts whole when the same place of the page changes to another query', async () => {
    const readers = setUp(many(3, event)).readers
    const parts = createPageParts([query('day', 'events'), query('night', 'events')], readers)
    await parts.answer({ ...MAP, query: 'day', change: { zoomBy: 3 } })
    expect(await parts.answer({ ...MAP, query: 'night' })).toMatchObject({ isMoved: false })
    expect(await parts.answer({ ...MAP, query: 'day' })).toMatchObject({ isMoved: true })
  })
  it('stops fetching pictures of the map when a page asks without end, and still draws the points', async () => {
    const { parts, readers } = setUp(many(3, event))
    for (let step = 0; step < 150; step++) await parts.answer({ ...MAP, width: 300 + step })
    expect(vi.mocked(readers.readMapImage).mock.calls.length).toBeLessThanOrEqual(100)
    const last = (await parts.answer({ ...MAP, width: 700 })) as MapAnswer
    expect(last.image).toBeNull()
    expect(placesOf(last)).toEqual([0, 1, 2])
  })
})

describe('the gallery', () => {
  it('shows only what the manager may open: a photo that does not open is an empty tile, never its address', async () => {
    const { parts } = setUp(many(3, photo), { readPhotos: async () => new Map([['m1', 'data:image/jpeg;base64,ONE']]) })
    const { photos, total } = (await parts.answer(GALLERY)) as GalleryAnswer
    expect(total).toBe(3)
    expect(photos.map(({ image }) => image)).toEqual([null, 'data:image/jpeg;base64,ONE', null])
    expect(JSON.stringify(photos)).not.toMatch(/m0|e0|http/)
  })
  it('asks for the photos of the query, with the dates and filters of the report', async () => {
    const { parts, readers } = setUp(many(40, photo))
    const { photos, total } = (await parts.answer(GALLERY)) as GalleryAnswer
    expect([photos.length, total]).toEqual([12, 40])
    expect(readers.readRecords).toHaveBeenCalledWith(query('pics', 'media'), 'media', 12)
    expect(photos[0]).toMatchObject({ place: 0, isVideo: false, label: '03.12.2026, חילוץ, 6' })
  })
  it('keeps to the limit of the query', async () => {
    const { parts } = setUp(many(40, photo))
    const { photos, total } = (await parts.answer({ ...GALLERY, query: 'few' })) as GalleryAnswer
    expect([photos.length, total]).toEqual([5, 5])
  })
  it('marks a video, and does not download it as a picture', async () => {
    const { parts, readers } = setUp([photo(1), photo(2, 'video')])
    const { photos } = (await parts.answer(GALLERY)) as GalleryAnswer
    expect(photos.map(({ isVideo }) => isVideo)).toEqual([false, true])
    expect(readers.readPhotos).toHaveBeenCalledWith(['m1'], undefined)
  })
  it('gives the printed page as many photos as were opened on the screen', async () => {
    const { parts } = setUp(many(40, photo))
    await parts.answer({ ...GALLERY, count: 24 })
    expect(((await parts.answer(GALLERY)) as GalleryAnswer).photos).toHaveLength(24)
  })
  it('passes on until when the printed page waits for photos', async () => {
    const { parts, readers } = setUp(many(1, photo))
    await parts.answer(GALLERY, 5500)
    expect(readers.readPhotos).toHaveBeenCalledWith(['m0'], 5500)
  })
  it('keeps every photo in its place when a newer one was uploaded meanwhile', async () => {
    const readRecords = vi.fn()
      .mockResolvedValueOnce({ total: 20, records: many(12, photo) })
      .mockResolvedValue({ total: 21, records: [photo(99), ...many(20, photo)] })
    const { parts } = setUp([], { readRecords })
    await parts.answer(GALLERY)
    const { photos } = (await parts.answer({ ...GALLERY, count: 24 })) as GalleryAnswer
    expect(photos).toHaveLength(21)
    expect(parts.behind({ query: 'pics', places: [0] })?.chosen).toEqual([photo(0)])
    expect(parts.behind({ query: 'pics', places: [11] })?.chosen).toEqual([photo(11)])
  })
  it('never brings more than 96 photos into one gallery', async () => {
    const { parts } = setUp(many(200, photo))
    expect(await parts.answer({ ...GALLERY, count: 5000 })).toMatchObject({ total: 200, isFull: true })
    expect(((await parts.answer(GALLERY)) as GalleryAnswer).photos).toHaveLength(96)
  })
})

describe('what a page may ask', () => {
  it.each<[string, unknown]>([
    ['an unknown query', { ...MAP, query: 'other' }],
    ['a map of photos', { ...MAP, query: 'pics' }],
    ['a gallery of events', { ...GALLERY, query: 'places' }],
    ['a map of numbers', { ...MAP, query: 'sum' }],
    ...[Number.NaN, 0, -5, Infinity, '600', 1e9].map((width): [string, unknown] => [`a map ${width} wide`, { ...MAP, width }]),
    ['something else', { kind: 'secrets', query: 'places' }],
    ['nothing', null],
  ])('refuses %s, and reads nothing', async (_, ask) => {
    const { parts, readers } = setUp(many(3, event))
    expect(await parts.answer(ask)).toHaveProperty('problem')
    expect(readers.readRecords).not.toHaveBeenCalled()
  })
  it.each([[Number.NaN], [-1], ['12'], [undefined]])('gives a usual number of photos when a page asks for %s', async (count) => {
    const { parts } = setUp(many(200, photo))
    expect(((await parts.answer({ ...GALLERY, count })) as GalleryAnswer).photos).toHaveLength(12)
  })
  it('never takes a failed reading for events without a point or for photos that may not be opened', async () => {
    const readPoints = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue(new Map([['e1', { lat: 32, lng: 35 }]]))
    const readPhotos = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue(new Map([['e1', 'data:']]))
    const { parts } = setUp([event(1)], { readPoints, readPhotos })
    expect(await parts.answer(MAP)).toHaveProperty('problem')
    expect(await parts.answer(MAP)).toMatchObject({ onMap: 1 })
    expect(await parts.answer(GALLERY)).toHaveProperty('problem')
    expect(await parts.answer(GALLERY)).toMatchObject({ photos: [{ image: 'data:' }] })
  })
  it('tells the page only that reading failed, and tries again when asked again', async () => {
    const readRecords = vi.fn().mockRejectedValueOnce(new Error('jwt secret')).mockResolvedValue({ total: 1, records: [event(1)] })
    const { parts } = setUp([], { readRecords })
    const failed = await parts.answer(MAP)
    expect(failed).toHaveProperty('problem')
    expect(JSON.stringify(failed)).not.toContain('jwt')
    expect(await parts.answer(MAP)).toMatchObject({ total: 1 })
  })
})

describe('a click in the map or the gallery', () => {
  it('opens the events of a mark', async () => {
    const { parts } = setUp(many(5, event))
    await parts.answer(MAP)
    expect(parts.behind({ query: 'places', places: [1, 3] })).toEqual({ source: 'events', title: '2 אירועים על המפה', chosen: [event(1), event(3)] })
  })
  it('opens one photo', async () => {
    const { parts } = setUp(many(5, photo))
    await parts.answer(GALLERY)
    expect(parts.behind({ query: 'pics', places: [4] })).toEqual({ source: 'media', title: 'חילוץ, 6', chosen: [photo(4)] })
  })
  it.each([[{ query: 'places', places: [99] }], [{ query: 'places', places: 'all' }], [{ query: 'places', places: [-1] }], [{ query: 'places', places: [0.5] }], [{ query: 'places', places: [] }], [{ query: 'pics', places: [0] }], [{ query: 'sum', places: [0] }], [null]])('ignores %j', async (opened) => {
    const { parts } = setUp(many(5, event))
    await parts.answer(MAP)
    expect(parts.behind(opened)).toBeNull()
  })
})
