import { fetchEventDetail, type EventResponderDetail } from '../events'
import { targetDimensions } from '../compressEventImage'
import type { EventMediaTakenWhen } from '../eventMedia'
import { supabase } from '../supabase'
import { mapTreatedPlateRows } from '../treatedPlates'
import { buildEventReport, eventReportFileName, type EventReportPhoto } from './eventReportModel'
import type { EventReportAssets } from './renderEventReportPdf'

/** Asks for a refresh too: a tab opened before a new version cannot load the PDF code. */
export const EVENT_REPORT_FAILED = 'הפקת הדוח נכשלה. בדקו את החיבור, רעננו את הדף ונסו שוב.'
export const EVENT_REPORT_REPLACED_LETTERS =
  'חלק מהטקסט כתוב בשפה שהדוח לא תומך בה, והאותיות הוחלפו בסימני שאלה.'

/** Enough for a sharp half-page print, without a file too big to send. */
const PHOTO_LONG_EDGE = 1200
const PHOTO_QUALITY = 0.8
/** Photos opened at once. More could run a phone out of memory. */
const PHOTOS_AT_ONCE = 4

type PhotoRow = {
  storage_path: string
  caption: string | null
  taken_when: EventMediaTakenWhen
  created_at: string
  plates: { treated_plate: { plate_type: string | null; plate_number: string | null } | null }[]
}

/**
 * Builds the report from what is saved now and downloads it. Throws when any part fails
 * to load: an official record must not leave out a photo without saying so.
 * Tells whether letters the fonts lack were printed as question marks.
 */
export async function downloadEventReport(
  eventId: string,
  issuedBy: string,
): Promise<{ replacedLetters: boolean }> {
  const [event, sharedTreated, photos, assets, { renderEventReportPdf }] = await Promise.all([
    fetchEventDetail(eventId),
    fetchSharedTreated(eventId),
    fetchReportPhotos(eventId),
    fetchReportAssets(),
    // The PDF code is large, so it loads only when a report is asked for.
    import('./renderEventReportPdf'),
  ])
  if (!event) throw new Error('Event not found')
  const report = buildEventReport({ event, sharedTreated, photos, issuedBy, issuedAt: new Date() })
  const { pdf, replacedLetters } = await renderEventReportPdf(report, assets)
  saveFile(pdf, eventReportFileName(event))
  return { replacedLetters }
}

async function fetchSharedTreated(eventId: string): Promise<EventResponderDetail['treated']> {
  const { data, error } = await supabase
    .from('event_treated_vehicles')
    .select('quantity, kind:vehicle_kinds(name)')
    .eq('event_id', eventId)
  if (error) throw new Error(error.message)
  return data as unknown as EventResponderDetail['treated']
}

async function fetchReportPhotos(eventId: string): Promise<EventReportPhoto[]> {
  const { data, error } = await supabase
    .from('event_media')
    .select(
      'storage_path, caption, taken_when, created_at, plates:event_media_plates(treated_plate:event_treated_plates(plate_type, plate_number))',
    )
    .eq('event_id', eventId)
    .like('mime_type', 'image/%')
  if (error) throw new Error(error.message)
  const rows = data as unknown as PhotoRow[]
  const photos: EventReportPhoto[] = []
  for (let index = 0; index < rows.length; index += PHOTOS_AT_ONCE) {
    photos.push(...(await Promise.all(rows.slice(index, index + PHOTOS_AT_ONCE).map(loadReportPhoto))))
  }
  return photos
}

async function loadReportPhoto(row: PhotoRow): Promise<EventReportPhoto> {
  const { data, error } = await supabase.storage.from('event-media').download(row.storage_path)
  if (error) throw new Error(error.message)
  return {
    takenWhen: row.taken_when,
    createdAt: row.created_at,
    caption: row.caption,
    plates: mapTreatedPlateRows(row.plates.flatMap(({ treated_plate }) => treated_plate ?? [])),
    jpeg: await printableJpeg(data),
  }
}

/** Redraws the picture, so any stored type ends up as an upright JPEG of a printable size. */
async function printableJpeg(picture: Blob): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(picture)
  const { width, height } = targetDimensions(bitmap.width, bitmap.height, PHOTO_LONG_EDGE)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas is not available')
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const jpeg = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/jpeg', PHOTO_QUALITY)
  })
  if (!jpeg) throw new Error('Photo could not be converted')
  return new Uint8Array(await jpeg.arrayBuffer())
}

async function fetchReportAssets(): Promise<EventReportAssets> {
  const [regular, medium, semibold, bold, brand, logo, unitLogoPng] = await Promise.all([
    fetchAsset('/fonts/report/report-400.ttf'),
    fetchAsset('/fonts/report/report-500.ttf'),
    fetchAsset('/fonts/report/report-600.ttf'),
    fetchAsset('/fonts/report/report-700.ttf'),
    fetchAsset('/fonts/report/report-brand.ttf'),
    fetchAsset('/favicon.svg'),
    fetchAsset('/unit-logo.png'),
  ])
  return {
    fonts: { regular, medium, semibold, bold, brand },
    logoSvg: new TextDecoder().decode(logo),
    unitLogoPng,
  }
}

async function fetchAsset(path: string): Promise<ArrayBuffer> {
  const response = await fetch(path)
  if (!response.ok) throw new Error(`${path}: ${response.status}`)
  return response.arrayBuffer()
}

function saveFile(pdf: Uint8Array, fileName: string): void {
  const url = URL.createObjectURL(new Blob([pdf as BlobPart], { type: 'application/pdf' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  // Safari reads the file after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
