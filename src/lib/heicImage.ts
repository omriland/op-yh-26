/**
 * HEIC / HEIF photos (Samsung "high efficiency pictures", iPhone originals)
 * that Chrome and Firefox cannot decode. They are converted to JPEG in the
 * browser as soon as they are picked, so the preview, compression and upload
 * only ever see a JPEG.
 */

const HEIC_TYPES = new Set(['image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence'])
const HEIC_EXTENSION = /\.hei[cf]$/i

export function isHeicFile(file: { type: string; name?: string }): boolean {
  if (HEIC_TYPES.has(file.type.toLowerCase())) return true
  // Some pickers (and Windows without the HEIF extension) report no image type.
  if (file.type.startsWith('image/')) return false
  return HEIC_EXTENSION.test(file.name ?? '')
}

/** A HEIC header, with its list of picture sizes, sits well inside this. */
const HEIC_HEADER_READ_BYTES = 1024 * 1024
const ISPE_BOX_BYTES = 20
const ISPE_TAG = [0x69, 0x73, 0x70, 0x65]

/**
 * The size of the main picture in a HEIC file, read from its "ispe" boxes without
 * opening the picture. Thumbnails and tiles are listed too, so the biggest one wins.
 */
export function readHeicSize(bytes: Uint8Array): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let best: { width: number; height: number } | null = null
  for (let at = 4; at + ISPE_BOX_BYTES - 4 <= bytes.length; at += 1) {
    if (!ISPE_TAG.every((value, index) => bytes[at + index] === value)) continue
    if (view.getUint32(at - 4) !== ISPE_BOX_BYTES) continue
    const width = view.getUint32(at + 8)
    const height = view.getUint32(at + 12)
    if (width === 0 || height === 0) continue
    if (!best || width * height > best.width * best.height) best = { width, height }
  }
  return best
}

export async function readHeicSizeFromBlob(
  blob: Blob,
): Promise<{ width: number; height: number } | null> {
  const head = new Uint8Array(await blob.slice(0, HEIC_HEADER_READ_BYTES).arrayBuffer())
  return readHeicSize(head)
}

/**
 * True when the HEIC picture has more pixels than the converter can safely hold.
 * The converter opens the whole picture first, so it is checked before converting.
 * An unreadable header is not a reason to refuse: conversion is still tried.
 */
export async function heicHasTooManyPixels(
  file: Blob,
  maxPixels: number,
  readSize: (blob: Blob) => Promise<{ width: number; height: number } | null> = readHeicSizeFromBlob,
): Promise<boolean> {
  try {
    const size = await readSize(file)
    return size !== null && size.width * size.height > maxPixels
  } catch {
    return false
  }
}

type HeicConvert = (blob: Blob) => Promise<Blob>

// The decoder is about 3 MB, so it loads only when a HEIC photo is picked.
const defaultConvert: HeicConvert = async (blob) => {
  const { heicTo } = await import('heic-to')
  return heicTo({ blob, type: 'image/jpeg', quality: 0.9 })
}

/** The photo as a JPEG file, or null when it could not be decoded. */
export async function heicToJpegFile(
  file: File,
  convert: HeicConvert = defaultConvert,
): Promise<File | null> {
  try {
    const jpeg = await convert(file)
    if (!jpeg.size) return null
    const name = HEIC_EXTENSION.test(file.name)
      ? file.name.replace(HEIC_EXTENSION, '.jpg')
      : `${file.name || 'photo'}.jpg`
    return new File([jpeg], name, { type: 'image/jpeg', lastModified: file.lastModified })
  } catch {
    return null
  }
}
