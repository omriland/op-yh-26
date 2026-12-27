/**
 * Driving distances from OSRM's public server, for the driving-distance function.
 * Pure helpers with no Deno dependencies, so vitest can check them.
 *
 * The server's policy (https://map.project-osrm.org/about.html): at most one request a
 * second, no heavy use, a valid user agent, and OpenStreetMap credit on screen.
 */
export type Coordinate = { lat: number; lng: number }

export type DistanceRequest = { origin: Coordinate; points: Coordinate[] }

const OSRM_TABLE_URL = 'https://router.project-osrm.org/table/v1/driving/'

/** The public server refuses a table of more than 100 coordinates, the origin included. */
export const POINTS_PER_TABLE = 99
export const MAX_POINTS = 2 * POINTS_PER_TABLE

/** A little over a second, so clock differences never bring two requests under one second. */
export const REQUEST_GAP_MS = 1100
/** Past this wait the apps show the straight line instead. */
export const MAX_QUEUE_WAIT_MS = 3000
/** For the whole answer, the queue included. The apps stop waiting after 6 seconds. */
export const ANSWER_DEADLINE_MS = 5000

/** Israel and its surroundings, so the function cannot serve as a general routing proxy. */
const SERVICE_AREA = { south: 29, north: 34, west: 33.5, east: 36.5 }

function parseCoordinate(value: unknown): Coordinate | null {
  if (typeof value !== 'object' || value === null) return null
  const { lat, lng } = value as { lat?: unknown; lng?: unknown }
  if (typeof lat !== 'number' || typeof lng !== 'number') return null
  const isInServiceArea =
    lat >= SERVICE_AREA.south &&
    lat <= SERVICE_AREA.north &&
    lng >= SERVICE_AREA.west &&
    lng <= SERVICE_AREA.east
  return isInServiceArea ? { lat, lng } : null
}

export function parseDistanceRequest(body: unknown): DistanceRequest | null {
  if (typeof body !== 'object' || body === null) return null
  const { origin: rawOrigin, points: rawPoints } = body as { origin?: unknown; points?: unknown }
  const origin = parseCoordinate(rawOrigin)
  if (!origin || !Array.isArray(rawPoints)) return null
  if (rawPoints.length === 0 || rawPoints.length > MAX_POINTS) return null
  const points: Coordinate[] = []
  for (const rawPoint of rawPoints) {
    const point = parseCoordinate(rawPoint)
    if (!point) return null
    points.push(point)
  }
  return { origin, points }
}

export function splitIntoTables(points: Coordinate[]): Coordinate[][] {
  const tables: Coordinate[][] = []
  for (let start = 0; start < points.length; start += POINTS_PER_TABLE) {
    tables.push(points.slice(start, start + POINTS_PER_TABLE))
  }
  return tables
}

/** Asks for the drive from every point to the origin. OSRM writes longitude first. */
export function osrmTableUrl(origin: Coordinate, points: Coordinate[]): string {
  const coordinates = [origin, ...points].map(({ lat, lng }) => `${lng},${lat}`).join(';')
  const sources = points.map((_, index) => index + 1).join(';')
  return `${OSRM_TABLE_URL}${coordinates}?sources=${sources}&destinations=0&annotations=distance`
}

/** Kilometres in the order of the points; null where no road connects. Null when the answer is unusable. */
export function kilometresFromTable(body: unknown, pointCount: number): (number | null)[] | null {
  if (typeof body !== 'object' || body === null) return null
  const { code, distances } = body as { code?: unknown; distances?: unknown }
  if (code !== 'Ok' || !Array.isArray(distances) || distances.length !== pointCount) return null
  return distances.map((row: unknown) => {
    const metres: unknown = Array.isArray(row) ? row[0] : null
    return typeof metres === 'number' ? metres / 1000 : null
  })
}

/**
 * Hands out start times at least REQUEST_GAP_MS apart. `reserve` returns how long to wait,
 * or null when the queue is already too long.
 */
export function createRequestQueue() {
  let nextStart = 0
  return {
    reserve(now: number): number | null {
      const start = Math.max(now, nextStart)
      const wait = start - now
      if (wait > MAX_QUEUE_WAIT_MS) return null
      nextStart = start + REQUEST_GAP_MS
      return wait
    },
  }
}
