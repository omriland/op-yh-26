/**
 * The map and the gallery of a report. The sealed page has no network, so it asks the app for them
 * and gets pictures and texts, never an address. What a page asks is untrusted: it can only name a
 * query of its own report.
 */
import type { ReportSource } from '../../../supabase/functions/_shared/reportCatalog'
import type { ResolvedQuery } from '../../../supabase/functions/_shared/reportQueries'
import { formatNumber } from '../format'
import { fitView, imageSize, marksOn, movedView, MAX_ZOOM, MIN_ZOOM } from './mapView'
import { mapNote } from './mapNotes'
import type { MapCoverage } from './mapNotes'
import type { LatLng, MapChange, MapMark, MapPoint, MapSize, MapView } from './mapView'
import { recordValue } from './pageData'
import type { ReportRecord } from './pageData'

export type MapAnswer = {
  kind: 'map'
  /** The picture under the marks, or null when it did not arrive or there is nothing to show on it. */
  image: string | null
  marks: (MapMark & { label: string })[]
  /** All the events of the query, and how many of them have a point. */
  total: number
  onMap: number
  /** The two numbers in words, with why events are missing. */
  note: string
  isMoved: boolean
  canZoomIn: boolean
  canZoomOut: boolean
}
export type GalleryAnswer = {
  kind: 'gallery'
  total: number
  /** No more photos can be opened in this gallery. */
  isFull: boolean
  /** `image` is null for a video and for a photo that did not open. */
  photos: { place: number; image: string | null; isVideo: boolean; label: string }[]
}
export type PartAnswer = MapAnswer | GalleryAnswer | { problem: string }
/** Records that the manager chose in a map or a gallery. */
export type ChosenRecords = { source: ReportSource; title: string; chosen: ReportRecord[] }

type FoundRecords = { total: number; records: ReportRecord[] }
export type PartReaders = {
  /** Without a count: every record of the query. */
  readRecords: (query: ResolvedQuery, source: ReportSource, count?: number) => Promise<FoundRecords>
  /** The points of those events that have one. */
  readPoints: (eventIds: string[]) => Promise<Map<string, LatLng>>
  readMapImage: (view: MapView, size: MapSize) => Promise<string | null>
  /** The photos that the signed-in manager may open, small. With a time to answer until: those that arrived by then. */
  readPhotos: (mediaIds: string[], until?: number) => Promise<Map<string, string>>
}
export type PageParts = {
  answer: (ask: unknown, until?: number) => Promise<PartAnswer>
  /** `opened` comes from inside the page. Anything it cannot name is ignored. */
  behind: (opened: unknown) => ChosenRecords | null
}

const PHOTOS_AT_FIRST = 12
const MAX_PHOTOS = 96
/** Every picture of a map costs money, and the page's own code can ask without end. */
const MAX_MAP_IMAGES = 100
const LONGEST_SIDE = 4000
const REFUSED = { problem: 'הבקשה לא מוכרת' }
const NOT_READ = { problem: 'החלק הזה לא נטען.' }

type Fields = Record<string, unknown>
const asFields = (raw: unknown): Fields => (raw && typeof raw === 'object' ? (raw as Fields) : {})
const isSide = (value: unknown): value is number => typeof value === 'number' && value >= 1 && value <= LONGEST_SIDE

function describeRecord(record: ReportRecord, columns: string[]): string {
  return columns.map((column) => recordValue(record, column)).filter((value) => value !== '').join(', ')
}

/** Remembers what was read, so that a second ask reads nothing. A failed reading is forgotten. */
function rememberOnce<T>() {
  const known = new Map<string, Promise<T>>()
  return (key: string, read: () => Promise<T>): Promise<T> => {
    const before = known.get(key)
    if (before) return before
    const reading = read()
    known.set(key, reading)
    reading.catch(() => known.delete(key))
    return reading
  }
}

const NO_PICTURE = 'תמונת המפה לא נטענה, והנקודות במקומה.'

/** `onMapsRead` hears about all the maps read so far, each time another one was read. */
export function createPageParts(queries: ResolvedQuery[], readers: PartReaders, onMapsRead?: (maps: MapCoverage[]) => void): PageParts {
  /** The records already shown, by query, for a click on one of them. */
  const shown = new Map<string, ReportRecord[]>()
  const galleries = new Map<string, FoundRecords>()
  const coverageOf = new Map<string, MapCoverage>()
  const mapOnce = rememberOnce<{ total: number; records: ReportRecord[]; points: MapPoint[] }>()
  const imageOnce = rememberOnce<string | null>()
  let imageCount = 0
  /** What the screen shows of each map and gallery. The printed page asks again and gets the same. */
  const views = new Map<string, MapView>()
  const photoCounts = new Map<string, number>()
  /** A page may show two queries in the same place, one after the other. */
  const placeOf = (chart: unknown, query: ResolvedQuery) => JSON.stringify([chart, query.id])

  async function readMap(query: ResolvedQuery) {
    const { total, records } = await readers.readRecords(query, 'events')
    const pointOf = await readers.readPoints(records.map(({ id }) => id))
    shown.set(query.id, records)
    const points = records.flatMap(({ id }, place): MapPoint[] => {
      const point = pointOf.get(id)
      return point ? [{ ...point, place }] : []
    })
    coverageOf.set(query.id, { label: query.label, total, onMap: points.length })
    onMapsRead?.(queries.flatMap(({ id }) => coverageOf.get(id) ?? []))
    return { total, records, points }
  }

  function readImage(view: MapView, size: MapSize): Promise<string | null> {
    const wanted = imageSize(size)
    return imageOnce(JSON.stringify([view, wanted]), async () => {
      if (imageCount >= MAX_MAP_IMAGES) return null
      imageCount += 1
      const image = await readers.readMapImage(view, wanted)
      if (image) return image
      // Neither counted nor remembered, so the next ask tries again.
      imageCount -= 1
      throw new Error('no map image')
    }).catch(() => null)
  }

  async function answerMap(query: ResolvedQuery, chart: string, size: MapSize, change: MapChange): Promise<MapAnswer> {
    const { total, records, points } = await mapOnce(query.id, () => readMap(query))
    const nothing: MapAnswer = { kind: 'map', image: null, marks: [], total, onMap: 0, note: mapNote({ total, onMap: 0 }), isMoved: false, canZoomIn: false, canZoomOut: false }
    if (points.length === 0) return nothing
    if (change.isWhole) views.delete(chart)
    const isChanged = Boolean(change.zoomBy || change.panX || change.panY)
    if (isChanged) views.set(chart, movedView(views.get(chart) ?? fitView(points, size), change, size))
    const view = views.get(chart) ?? fitView(points, size)
    const labelOf = (places: number[]) =>
      places.length === 1 ? describeRecord(records[places[0]], ['date', 'type', 'road', 'location']) : `${formatNumber(places.length)} אירועים`
    const image = await readImage(view, size)
    const note = mapNote({ total, onMap: points.length })
    return {
      ...nothing,
      image,
      note: image ? note : `${note} ${NO_PICTURE}`,
      marks: marksOn(points, view, size).map((mark) => ({ ...mark, label: labelOf(mark.places) })),
      onMap: points.length,
      isMoved: views.has(chart),
      canZoomIn: view.zoom < MAX_ZOOM,
      canZoomOut: view.zoom > MIN_ZOOM,
    }
  }

  /**
   * The first photos of a query. A photo keeps its place once it was shown, also when a newer one
   * was uploaded since, because a click names a photo by its place.
   */
  async function readGallery(query: ResolvedQuery, count: number): Promise<FoundRecords> {
    const before = galleries.get(query.id)
    if (before && before.records.length >= Math.min(count, before.total)) return { ...before, records: before.records.slice(0, count) }
    const found = await readers.readRecords(query, 'media', count)
    const kept = galleries.get(query.id)?.records ?? []
    const keptIds = new Set(kept.map(({ id }) => id))
    const records = [...kept, ...found.records.filter(({ id }) => !keptIds.has(id))]
    galleries.set(query.id, { total: found.total, records })
    shown.set(query.id, records)
    return { total: found.total, records: records.slice(0, count) }
  }

  async function answerGallery(query: ResolvedQuery, chart: string, asked: unknown, until?: number): Promise<GalleryAnswer> {
    const wanted = typeof asked === 'number' && asked >= 1 ? Math.floor(asked) : PHOTOS_AT_FIRST
    const most = Math.min(MAX_PHOTOS, query.limit ?? MAX_PHOTOS)
    const count = Math.min(most, Math.max(wanted, photoCounts.get(chart) ?? 0))
    const { total: found, records } = await readGallery(query, count)
    const imageOf = await readers.readPhotos(records.filter(({ kind }) => kind !== 'video').map(({ id }) => id), until)
    photoCounts.set(chart, count)
    const photos = records.map((record, place) => ({
      place,
      image: imageOf.get(record.id) ?? null,
      isVideo: record.kind === 'video',
      label: describeRecord(record, ['date', 'type', 'road']),
    }))
    const total = Math.min(found, query.limit ?? found)
    return { kind: 'gallery', total, isFull: count >= Math.min(most, total), photos }
  }

  async function answer(ask: unknown, until?: number): Promise<PartAnswer> {
    const { kind, query: id, chart, width, height, change, count } = asFields(ask)
    const query = queries.find((candidate) => candidate.id === id)
    try {
      if (kind === 'map' && query?.rows === 'events' && isSide(width) && isSide(height)) {
        return await answerMap(query, placeOf(chart, query), { width, height }, asFields(change))
      }
      if (kind === 'gallery' && query?.rows === 'media') return await answerGallery(query, placeOf(chart, query), count, until)
      return REFUSED
    } catch {
      return NOT_READ
    }
  }

  function behind(opened: unknown): ChosenRecords | null {
    const { query: id, places } = asFields(opened)
    const source = queries.find((candidate) => candidate.id === id)?.rows
    const records = shown.get(String(id))
    if (!source || !records || !Array.isArray(places) || places.length === 0) return null
    const chosen = places.map((place) => records[place as number])
    if (chosen.some((record) => !record)) return null
    const title = source === 'media' ? describeRecord(chosen[0], ['type', 'road']) : `${formatNumber(chosen.length)} אירועים על המפה`
    return { source, title: chosen.length === 1 && source === 'events' ? 'אירוע על המפה' : title, chosen }
  }

  return { answer, behind }
}
