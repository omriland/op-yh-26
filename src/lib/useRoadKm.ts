import { useEffect, useState } from 'react'
import { fetchRoadKm, pointsToMeasure } from './roadDistance'
import { SEARCH_VIEW_RADIUS_KM, type MapPin, type RoadKmByPoint } from './userAddresses'

export type RoadKmStatus = 'loading' | 'ready' | 'failed'

type Origin = { lat: number; lng: number }

type RoadKmResult = {
  origin: Origin
  pins: MapPin[]
  status: 'ready' | 'failed'
  roadKm?: RoadKmByPoint
}

/** Road distances from the pins near `origin`. Until they arrive, `roadKm` is undefined. */
export function useRoadKm(
  origin: Origin | null,
  pins: MapPin[] | null,
): { roadKm?: RoadKmByPoint; status: RoadKmStatus } {
  const [result, setResult] = useState<RoadKmResult | null>(null)

  useEffect(() => {
    if (!origin || !pins) return
    let active = true
    fetchRoadKm(origin, pointsToMeasure(pins, origin, SEARCH_VIEW_RADIUS_KM))
      .then((roadKm) => {
        if (active) setResult({ origin, pins, status: 'ready', roadKm })
      })
      .catch(() => {
        if (active) setResult({ origin, pins, status: 'failed' })
      })
    return () => {
      active = false
    }
  }, [origin, pins])

  // An answer for an earlier search must not show for a moment under the new one.
  if (!result || result.origin !== origin || result.pins !== pins) return { status: 'loading' }
  return { roadKm: result.roadKm, status: result.status }
}
