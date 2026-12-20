import {
  EVENT_MEDIA_BAD_TYPE,
  EVENT_MEDIA_COMPRESS_FAIL,
  EVENT_MEDIA_DECODE_FAIL,
  EVENT_MEDIA_HEIC_FAIL,
  EVENT_MEDIA_ORIGINAL_TOO_LARGE,
  EVENT_MEDIA_RAW_UNSUPPORTED,
} from './eventMedia'
import { isHeicFile } from './heicImage'
import { type JpegInfo, orientedSize, readJpegInfoFromBlob } from './jpegHeader'
import { isRawPhotoFile } from './rawImage'

export const EVENT_MEDIA_MAX_ORIGINAL_BYTES = 50 * 1024 * 1024
export const EVENT_MEDIA_MAX_OUTPUT_BYTES = Math.floor(1.5 * 1024 * 1024)
export const EVENT_MEDIA_MAX_LONG_EDGE = 1600
/** Above this a failed shrunk open is not retried in full: it would likely crash the tab. */
export const EVENT_MEDIA_MAX_PLAIN_OPEN_PIXELS = 8000 * 6000
/**
 * Most pixels a picked photo may have. A 200 MP phone photo (about 200 million) must
 * pass; anything past this is unknown ground and is refused before it is opened.
 */
export const EVENT_MEDIA_MAX_ORIGINAL_PIXELS = 220_000_000
export const EVENT_MEDIA_TARGET_BYTES = 700 * 1024
export const EVENT_MEDIA_QUALITY_STEPS = [0.72, 0.6, 0.5] as const

export type CompressOk = { ok: true; blob: Blob; width: number; height: number }
export type CompressFail = { ok: false; error: string }
export type ImageBitmapLike = { width: number; height: number; close?: () => void }
export type DecodeSize = { width: number; height: number }

export function rejectOriginalFile(file: Pick<File, 'type' | 'size'> & { name?: string }): string | null {
  if (!file.size) return EVENT_MEDIA_BAD_TYPE
  if (isRawPhotoFile(file)) return EVENT_MEDIA_RAW_UNSUPPORTED
  if (!file.type.startsWith('image/')) return EVENT_MEDIA_BAD_TYPE
  if (file.size > EVENT_MEDIA_MAX_ORIGINAL_BYTES) return EVENT_MEDIA_ORIGINAL_TOO_LARGE
  return null
}

export function targetDimensions(
  width: number,
  height: number,
  maxLongEdge: number = EVENT_MEDIA_MAX_LONG_EDGE,
): { width: number; height: number } {
  const longEdge = Math.max(width, height)
  if (longEdge <= maxLongEdge) return { width, height }
  const scale = maxLongEdge / longEdge
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

export function nextJpegQuality(byteSize: number, qualityIndex: number): number | null {
  if (byteSize <= EVENT_MEDIA_TARGET_BYTES) return null
  return EVENT_MEDIA_QUALITY_STEPS[qualityIndex + 1] ?? null
}

/** With `scaleTo` the browser opens the photo already small, never holding the full picture. */
async function defaultDecode(blob: Blob, scaleTo?: DecodeSize): Promise<ImageBitmapLike> {
  if (!scaleTo) return createImageBitmap(blob)
  return createImageBitmap(blob, {
    resizeWidth: scaleTo.width,
    resizeHeight: scaleTo.height,
    resizeQuality: 'medium',
  })
}

async function readSizeSafely(
  blob: Blob,
  readSize: (blob: Blob) => Promise<JpegInfo | null>,
): Promise<JpegInfo | null> {
  try {
    return await readSize(blob)
  } catch {
    return null
  }
}

/** The size to open at, or undefined when the photo is unknown or already small enough. */
function shrunkOpenSize(info: JpegInfo | null): DecodeSize | undefined {
  if (!info) return undefined
  const shown = orientedSize(info)
  const target = targetDimensions(shown.width, shown.height)
  const smaller = target.width < shown.width || target.height < shown.height
  return smaller ? target : undefined
}

function isTooBigToOpenInFull(info: JpegInfo | null): boolean {
  return info !== null && info.width * info.height > EVENT_MEDIA_MAX_PLAIN_OPEN_PIXELS
}

function hasTooManyPixels(info: JpegInfo | null): boolean {
  return info !== null && info.width * info.height > EVENT_MEDIA_MAX_ORIGINAL_PIXELS
}

/** False for a photo too big to draw in an image tag: its preview would be a second full open. */
export function canPreviewOriginal(info: JpegInfo | null): boolean {
  return !isTooBigToOpenInFull(info)
}

async function openPhoto(
  file: Blob,
  decode: (blob: Blob, scaleTo?: DecodeSize) => Promise<ImageBitmapLike>,
  info: JpegInfo | null,
): Promise<ImageBitmapLike> {
  const scaleTo = shrunkOpenSize(info)
  if (!scaleTo) return decode(file)
  try {
    return await decode(file, scaleTo)
  } catch (error) {
    if (isTooBigToOpenInFull(info)) throw error
    return decode(file)
  }
}

async function defaultEncode(
  image: ImageBitmapLike,
  width: number,
  height: number,
  quality: number,
): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  // JPEG has no transparency: a see-through PNG or screenshot would turn black without this.
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(image as CanvasImageSource, 0, 0, width, height)
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((next) => resolve(next), 'image/jpeg', quality)
  })
  // Safari keeps a canvas alive for a while; a zero size frees its memory now.
  canvas.width = 0
  canvas.height = 0
  if (!blob) throw new Error('toBlob')
  return blob
}

export async function compressEventImage(
  file: File,
  deps: {
    decode?: (blob: Blob, scaleTo?: DecodeSize) => Promise<ImageBitmapLike>
    readSize?: (blob: Blob) => Promise<JpegInfo | null>
    /** Size of the photo as the person picked it, when `file` is a converted copy of it. */
    pickedBytes?: number
    encode?: (
      image: ImageBitmapLike,
      width: number,
      height: number,
      quality: number,
    ) => Promise<Blob>
  } = {},
): Promise<CompressOk | CompressFail> {
  const rejected = rejectOriginalFile({
    type: file.type,
    size: deps.pickedBytes ?? file.size,
    name: file.name,
  })
  if (rejected) return { ok: false, error: rejected }

  const decode = deps.decode ?? defaultDecode
  const encode = deps.encode ?? defaultEncode

  const info = await readSizeSafely(file, deps.readSize ?? readJpegInfoFromBlob)
  if (hasTooManyPixels(info)) return { ok: false, error: EVENT_MEDIA_DECODE_FAIL }
  let image: ImageBitmapLike
  try {
    image = await openPhoto(file, decode, info)
  } catch {
    return { ok: false, error: isHeicFile(file) ? EVENT_MEDIA_HEIC_FAIL : EVENT_MEDIA_DECODE_FAIL }
  }

  const size = targetDimensions(image.width, image.height)
  let qualityIndex = 0
  let blob: Blob | null = null

  try {
    while (qualityIndex < EVENT_MEDIA_QUALITY_STEPS.length) {
      const quality = EVENT_MEDIA_QUALITY_STEPS[qualityIndex]
      blob = await encode(image, size.width, size.height, quality)
      const next = nextJpegQuality(blob.size, qualityIndex)
      if (next == null) break
      qualityIndex += 1
    }
  } catch {
    return { ok: false, error: EVENT_MEDIA_COMPRESS_FAIL }
  } finally {
    image.close?.()
  }

  if (!blob || blob.size > EVENT_MEDIA_MAX_OUTPUT_BYTES) {
    return { ok: false, error: EVENT_MEDIA_COMPRESS_FAIL }
  }

  return { ok: true, blob, width: size.width, height: size.height }
}
