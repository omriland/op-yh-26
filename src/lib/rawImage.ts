/**
 * Camera RAW photos (Samsung and Pixel DNG, Apple ProRAW, others). A browser cannot
 * open them, and they run from 25 MB to over 100 MB, so they are refused up front
 * with a message that points at the JPEG the camera saves beside them.
 */

const RAW_TYPE =
  /^image\/(x-adobe-dng|dng|x-dng|x-raw|x-[a-z]+-(cr2|cr3|nef|nrw|arw|raf|orf|rw2|pef|srw))$/i
const RAW_EXTENSION = /\.(dng|arw|cr2|cr3|nef|nrw|raf|orf|rw2|pef|srw|raw)$/i
const READABLE_IMAGE_TYPE = /^image\/(jpeg|png|webp|gif|avif|bmp|heic|heif)/i

export function isRawPhotoFile(file: { type: string; name?: string }): boolean {
  if (RAW_TYPE.test(file.type)) return true
  if (READABLE_IMAGE_TYPE.test(file.type)) return false
  return RAW_EXTENSION.test(file.name ?? '')
}
