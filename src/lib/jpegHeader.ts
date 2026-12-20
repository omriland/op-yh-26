export type JpegInfo = { width: number; height: number; orientation: number }

/** A camera header, even with a big maker note, sits well inside this. */
export const JPEG_HEADER_READ_BYTES = 1024 * 1024

const EXIF_ORIENTATION_TAG = 0x0112
const UPRIGHT = 1

function isStartOfFrame(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
}

function hasExifLabel(bytes: Uint8Array, start: number): boolean {
  const label = [0x45, 0x78, 0x69, 0x66, 0, 0]
  return label.every((value, index) => bytes[start + index] === value)
}

/** The camera rotation (1 to 8) from the TIFF block of an Exif segment, or null. */
function readExifOrientation(bytes: Uint8Array, tiffStart: number, end: number): number | null {
  if (tiffStart + 8 > end) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const byteOrder = view.getUint16(tiffStart)
  if (byteOrder !== 0x4949 && byteOrder !== 0x4d4d) return null
  const little = byteOrder === 0x4949
  if (view.getUint16(tiffStart + 2, little) !== 0x2a) return null
  const entriesAt = tiffStart + view.getUint32(tiffStart + 4, little)
  if (entriesAt + 2 > end) return null
  const count = view.getUint16(entriesAt, little)
  for (let index = 0; index < count; index += 1) {
    const entry = entriesAt + 2 + index * 12
    if (entry + 12 > end) return null
    if (view.getUint16(entry, little) !== EXIF_ORIENTATION_TAG) continue
    const value = view.getUint16(entry + 8, little)
    return value >= 1 && value <= 8 ? value : null
  }
  return null
}

/**
 * Width, height and camera rotation of a JPEG, read from its first bytes without
 * opening the picture. Null when the bytes are not a JPEG or the header is cut off.
 */
export function readJpegInfo(bytes: Uint8Array): JpegInfo | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let orientation = UPRIGHT
  let at = 2
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null
    const marker = bytes[at + 1]
    if (marker === 0xff) {
      at += 1
      continue
    }
    if (marker === 0xda || marker === 0xd9) return null
    const length = view.getUint16(at + 2)
    const end = at + 2 + length
    if (length < 2 || end > bytes.length) return null
    if (isStartOfFrame(marker)) {
      if (length < 7) return null
      const height = view.getUint16(at + 5)
      const width = view.getUint16(at + 7)
      return width > 0 && height > 0 ? { width, height, orientation } : null
    }
    if (marker === 0xe1 && hasExifLabel(bytes, at + 4)) {
      orientation = readExifOrientation(bytes, at + 10, end) ?? UPRIGHT
    }
    at = end
  }
  return null
}

/** The size the photo shows at, once the camera rotation is applied. */
export function orientedSize(info: JpegInfo): { width: number; height: number } {
  return info.orientation >= 5
    ? { width: info.height, height: info.width }
    : { width: info.width, height: info.height }
}

export async function readJpegInfoFromBlob(blob: Blob): Promise<JpegInfo | null> {
  const head = new Uint8Array(await blob.slice(0, JPEG_HEADER_READ_BYTES).arrayBuffer())
  return readJpegInfo(head)
}
