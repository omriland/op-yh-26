/** Where events stand on a map picture: the projection of Google's maps, crowds joined into one mark, and zoom. */
export type LatLng = { lat: number; lng: number }
/** `place`: which record of the query it is. */
export type MapPoint = LatLng & { place: number }
export type MapView = LatLng & { zoom: number }
export type MapSize = { width: number; height: number }
/** In percents of the picture, so a mark stays on its street when the picture is made larger or smaller. */
export type MapMark = { x: number; y: number; places: number[] }
export type MapChange = { zoomBy?: number; panX?: number; panY?: number; isWhole?: boolean }

/** Far enough for the whole country also on a very wide map, whose picture is stretched, or a very low one. */
export const MIN_ZOOM = 3
export const MAX_ZOOM = 18
/** A single event is shown with the towns around it. */
const CLOSEST_FIRST_ZOOM = 14
/** Pixels between two marks. Closer than that they would cover each other. */
export const MARK_GAP = 38
const EDGE = 30
const LONGEST_IMAGE_SIDE = 640
const WORLD_AT_ZOOM_0 = 256
const LAST_LATITUDE = 85

const clamp = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value))

/** What Google is asked for, which is at most 640 pixels, and how much larger it is drawn. */
export function imageSize({ width, height }: MapSize): MapSize & { stretch: number } {
  const stretch = Math.max(1, width / LONGEST_IMAGE_SIDE, height / LONGEST_IMAGE_SIDE)
  return { width: Math.round(width / stretch), height: Math.round(height / stretch), stretch }
}

/** The place in a world that is one wide and one high, from its north-west corner. */
function inWorld({ lat, lng }: LatLng): { x: number; y: number } {
  const sine = Math.sin((clamp(lat, -LAST_LATITUDE, LAST_LATITUDE) * Math.PI) / 180)
  return { x: lng / 360 + 0.5, y: 0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI) }
}

function fromWorld({ x, y }: { x: number; y: number }): LatLng {
  const north = Math.PI * (1 - 2 * y)
  return { lat: (Math.atan(Math.sinh(north)) * 180) / Math.PI, lng: (x - 0.5) * 360 }
}

const worldWidth = (zoom: number, size: MapSize) => WORLD_AT_ZOOM_0 * 2 ** zoom * imageSize(size).stretch

/** The closest view that shows every point. */
export function fitView(points: MapPoint[], size: MapSize): MapView {
  const places = points.map(inWorld)
  const xs = places.map(({ x }) => x)
  const ys = places.map(({ y }) => y)
  const [west, east, north, south] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  let zoom = CLOSEST_FIRST_ZOOM
  const isTooClose = () => {
    const world = worldWidth(zoom, size)
    return (east - west) * world > size.width - 2 * EDGE || (south - north) * world > size.height - 2 * EDGE
  }
  while (zoom > MIN_ZOOM && isTooClose()) zoom -= 1
  return { ...fromWorld({ x: (west + east) / 2, y: (north + south) / 2 }), zoom }
}

export function movedView(view: MapView, { zoomBy, panX, panY }: MapChange, size: MapSize): MapView {
  const asNumber = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0)
  const zoom = clamp(Math.round(view.zoom + asNumber(zoomBy)), MIN_ZOOM, MAX_ZOOM)
  const [right, down] = [asNumber(panX), asNumber(panY)]
  if (right === 0 && down === 0) return { ...view, zoom }
  const world = worldWidth(view.zoom, size)
  const middle = inWorld(view)
  return { ...fromWorld({ x: clamp(middle.x - right / world, 0, 1), y: clamp(middle.y - down / world, 0, 1) }), zoom }
}

/** The marks inside the view. A mark stands on its first event, and the events around it join it. */
export function marksOn(points: MapPoint[], view: MapView, size: MapSize): MapMark[] {
  const world = worldWidth(view.zoom, size)
  const middle = inWorld(view)
  const marks: { x: number; y: number; places: number[] }[] = []
  for (const point of points) {
    const spot = inWorld(point)
    const x = (spot.x - middle.x) * world + size.width / 2
    const y = (spot.y - middle.y) * world + size.height / 2
    if (x < 0 || y < 0 || x > size.width || y > size.height) continue
    const near = marks.find((mark) => Math.hypot(mark.x - x, mark.y - y) < MARK_GAP)
    if (near) near.places.push(point.place)
    else marks.push({ x, y, places: [point.place] })
  }
  return marks.map(({ x, y, places }) => ({ x: (x / size.width) * 100, y: (y / size.height) * 100, places }))
}
