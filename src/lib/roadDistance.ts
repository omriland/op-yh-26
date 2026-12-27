import { supabase } from './supabase'
import { haversineKm, pointKey, type RoadKmByPoint } from './userAddresses'

type Point = { lat: number; lng: number }

/** The driving-distance function refuses a longer list; the farthest points keep the straight line. */
export const MAX_ROAD_POINTS = 198
/** Past this the straight lines are more useful than more waiting. */
const ROAD_DISTANCE_TIMEOUT_MS = 6000

/** Each different point within the radius once, nearest first. */
export function pointsToMeasure(points: readonly Point[], origin: Point, maxKm: number): Point[] {
  const uniquePoints = new Map<string, Point & { airKm: number }>()
  for (const { lat, lng } of points) {
    const airKm = haversineKm(origin.lat, origin.lng, lat, lng)
    if (airKm <= maxKm) uniquePoints.set(pointKey({ lat, lng }), { lat, lng, airKm })
  }
  return [...uniquePoints.values()]
    .sort((a, b) => a.airKm - b.airKm)
    .slice(0, MAX_ROAD_POINTS)
    .map(({ lat, lng }) => ({ lat, lng }))
}

/** Sends coordinates only, never names. Throws when the distances could not be read. */
export async function fetchRoadKm(origin: Point, points: Point[]): Promise<RoadKmByPoint> {
  const roadKm = new Map<string, number>()
  if (points.length === 0) return roadKm
  const { data, error } = await supabase.functions.invoke('driving-distance', {
    body: { origin: { lat: origin.lat, lng: origin.lng }, points },
    timeout: ROAD_DISTANCE_TIMEOUT_MS,
  })
  if (error) throw error
  const kilometres: unknown = (data as { km?: unknown } | null)?.km
  if (!Array.isArray(kilometres) || kilometres.length !== points.length) {
    throw new Error('driving-distance returned an unusable answer')
  }
  points.forEach((point, index) => {
    const km: unknown = kilometres[index]
    if (typeof km === 'number') roadKm.set(pointKey(point), km)
  })
  return roadKm
}
