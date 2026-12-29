import { isVideoMedia } from '../eventMedia'
import { buildMapImageUrl } from '../staticMaps'
import { supabase } from '../supabase'
import type { LatLng } from './mapView'
import type { PartReaders } from './pageParts'
import { readAllRecords } from './reportApi'

const IDS_IN_A_CALL = 150
const SIGNED_FOR_SECONDS = 3600
const SMALL_PHOTO_SIDE = 560
const SMALL_PHOTO_QUALITY = 0.78
const MAX_KEPT_PHOTOS = 300
/** Shorter than a printed page waits. A picture that hangs is one that did not arrive. */
const PICTURE_TIMEOUT_MS = 6000
/** Few enough for each to arrive in time on a slow phone line. */
const PHOTOS_AT_ONCE = 4

/** Ids travel in the address of the call, which has a longest length. */
async function readInParts<T>(ids: string[], read: (some: string[]) => Promise<T[]>): Promise<T[]> {
  const parts: string[][] = []
  for (let first = 0; first < ids.length; first += IDS_IN_A_CALL) parts.push(ids.slice(first, first + IDS_IN_A_CALL))
  return (await Promise.all(parts.map(read))).flat()
}

type EventPoint = { id: string; origin: 'manual' | 'shift'; event_date: string; police_event_id: string | null; is_demo: boolean; location_lat: number | null; location_lng: number | null }
const POINT_COLUMNS = 'id, origin, event_date, police_event_id, is_demo, location_lat, location_lng'
const pointOf = ({ location_lat: lat, location_lng: lng }: EventPoint): LatLng | null => (lat === null || lng === null ? null : { lat, lng })
const writtenIn = (origin: EventPoint['origin'], { event_date, police_event_id, is_demo }: EventPoint) => `${origin} ${event_date} ${is_demo} ${police_event_id?.trim()}`

/** One event may be written twice, by hand and in a shift, and is counted once. The point may be on the other one. */
async function readTwinPoints(rows: EventPoint[]): Promise<Map<string, LatLng>> {
  const numbers = [...new Set(rows.flatMap((row) => row.police_event_id?.trim() || []))]
  const twins = await readInParts(numbers, async (some) => {
    const { data, error } = await supabase.from('events').select(POINT_COLUMNS).eq('is_cancelled', false).in('police_event_id', some)
    if (error) throw error
    return data as EventPoint[]
  })
  // The first one in the order of ids wins, as in the counting of the database, so it is set last.
  twins.sort((a, b) => b.id.localeCompare(a.id))
  return new Map(twins.flatMap((twin) => (pointOf(twin) ? [[writtenIn(twin.origin, twin), pointOf(twin)!] as const] : [])))
}

export async function readPoints(eventIds: string[]): Promise<Map<string, LatLng>> {
  const rows = await readInParts(eventIds, async (ids) => {
    const { data, error } = await supabase.from('events').select(POINT_COLUMNS).in('id', ids)
    if (error) throw error
    return data as EventPoint[]
  })
  const twinPoints = await readTwinPoints(rows.filter((row) => !pointOf(row)))
  return new Map(rows.flatMap((row) => {
    const point = pointOf(row) ?? twinPoints.get(writtenIn(row.origin === 'shift' ? 'manual' : 'shift', row))
    return point ? [[row.id, point] as const] : []
  }))
}

function asDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

const readMapImage: PartReaders['readMapImage'] = async ({ lat, lng, zoom }, { width, height }) => {
  const url = buildMapImageUrl({ lat, lng, zoom, width, height })
  if (!url) return null
  try {
    const answer = await fetch(url, { signal: AbortSignal.timeout(PICTURE_TIMEOUT_MS) })
    return answer.ok ? await asDataUrl(await answer.blob()) : null
  } catch {
    return null
  }
}

/** The photo as a small picture inside a text, because the sealed page cannot open an address. */
async function smallPhoto(url: string): Promise<string> {
  const answer = await fetch(url, { signal: AbortSignal.timeout(PICTURE_TIMEOUT_MS) })
  if (!answer.ok) throw new Error(`photo ${answer.status}`)
  const picture = await createImageBitmap(await answer.blob())
  const shrink = Math.min(1, SMALL_PHOTO_SIDE / Math.max(picture.width, picture.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(picture.width * shrink)
  canvas.height = Math.round(picture.height * shrink)
  canvas.getContext('2d')?.drawImage(picture, 0, 0, canvas.width, canvas.height)
  picture.close()
  return canvas.toDataURL('image/jpeg', SMALL_PHOTO_QUALITY)
}

type MediaFile = { id: string; storage_path: string; mime_type: string; caption: string | null }
async function readFiles(mediaIds: string[]): Promise<MediaFile[]> {
  return readInParts(mediaIds, async (ids) => {
    const { data, error } = await supabase.from('event_media').select('id, storage_path, mime_type, caption').in('id', ids)
    if (error) throw error
    return data as MediaFile[]
  })
}

/** Every change of a report draws its page again, so its photos are kept. The oldest leave first. */
const keptPhotos = new Map<string, string>()
function keepPhoto(id: string, image: string) {
  keptPhotos.set(id, image)
  for (const oldest of keptPhotos.keys()) {
    if (keptPhotos.size <= MAX_KEPT_PHOTOS) break
    keptPhotos.delete(oldest)
  }
}

/** The storage signs an address only for a photo that the signed-in manager may open. */
async function readPhotos(mediaIds: string[], patienceMs?: number): Promise<Map<string, string>> {
  // Asked every time, also for a kept photo: it may have been removed, or somebody else signed in.
  const allowed = await readFiles(mediaIds)
  const found = new Map(allowed.flatMap(({ id }) => (keptPhotos.has(id) ? [[id, keptPhotos.get(id)!] as const] : [])))
  const files = allowed.filter(({ id }) => !found.has(id))
  if (files.length === 0) return found
  const { data, error } = await supabase.storage.from('event-media').createSignedUrls(files.map((file) => file.storage_path), SIGNED_FOR_SECONDS)
  if (error) throw error
  const waiting = files.map(({ id }, place) => ({ id, url: data[place]?.signedUrl }))
  async function openWaiting() {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      // One photo that does not open is an empty tile, and the others are still shown.
      const image = next.url ? await smallPhoto(next.url).catch(() => null) : null
      if (!image) continue
      keepPhoto(next.id, image)
      found.set(next.id, image)
    }
  }
  const allOpened = Promise.all(Array.from({ length: PHOTOS_AT_ONCE }, openWaiting))
  // Those that arrive after the patience ran out are kept for the next time.
  await (patienceMs ? Promise.race([allOpened, new Promise((resolve) => setTimeout(resolve, patienceMs))]) : allOpened)
  return found
}

export type OpenedMedia = { url: string; isVideo: boolean; caption: string | null }
/** One photo or video in its full size, or null when it cannot be opened. */
export async function readFullMedia(mediaId: string): Promise<OpenedMedia | null> {
  const [file] = await readFiles([mediaId])
  if (!file) return null
  const { data } = await supabase.storage.from('event-media').createSignedUrl(file.storage_path, SIGNED_FOR_SECONDS)
  return data?.signedUrl ? { url: data.signedUrl, isVideo: isVideoMedia(file.mime_type), caption: file.caption } : null
}

export const partReaders: PartReaders = { readRecords: readAllRecords, readPoints, readMapImage, readPhotos }
