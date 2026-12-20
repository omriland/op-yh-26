import { compressEventImage, EVENT_MEDIA_MAX_OUTPUT_BYTES } from './compressEventImage'
import {
  addEventEnrichment,
  ENRICHMENT_IMAGES_MAX,
  enrichmentSaveError,
} from './eventEnrichments'
import { EVENT_MEDIA_COMPRESS_FAIL, EVENT_MEDIA_HEIC_FAIL, EVENT_MEDIA_NETWORK } from './eventMedia'
import { heicToJpegFile, isHeicFile } from './heicImage'
import { supabase } from './supabase'

export const ENRICHMENT_IMAGE_BUCKET = 'event-enrichment-images'
export const ENRICHMENT_IMAGE_MAX_BYTES = EVENT_MEDIA_MAX_OUTPUT_BYTES
export const ENRICHMENT_IMAGE_BAD_TYPE = 'לא ניתן לצרף קובץ זה. בחרו תמונה.'

const SIGNED_URL_SECONDS = 3600
/** Links are signed again a little before they stop working. */
export const SIGNED_URL_REFRESH_MS = (SIGNED_URL_SECONDS - 300) * 1000

export const enrichmentImageFileInputAttributes = {
  accept: 'image/*,.heic,.heif',
  multiple: true,
}

type PickableFile = { type: string; name?: string }

export type PickedEnrichmentImages<T extends PickableFile> = {
  accepted: T[]
  unsupported: number
  overCap: number
}

function isImageOrHeic(file: PickableFile): boolean {
  return file.type.startsWith('image/') || isHeicFile(file)
}

/** Keeps the images and HEIC photos that still fit under the cap of 5. */
export function pickEnrichmentImageFiles<T extends PickableFile>(
  files: readonly T[],
  alreadyChosen: number,
): PickedEnrichmentImages<T> {
  const supported = files.filter(isImageOrHeic)
  const freeSlots = Math.max(0, ENRICHMENT_IMAGES_MAX - alreadyChosen)
  return {
    accepted: supported.slice(0, freeSlots),
    unsupported: files.length - supported.length,
    overCap: Math.max(0, supported.length - freeSlots),
  }
}

export type PreparedEnrichmentImage = { ok: true; blob: Blob } | { ok: false; error: string }

type PrepareDeps = {
  convertHeic: (file: File) => Promise<File | null>
  compress: typeof compressEventImage
}

const defaultPrepareDeps: PrepareDeps = {
  convertHeic: heicToJpegFile,
  compress: compressEventImage,
}

/** Converts a HEIC photo to JPEG when needed, then compresses it for upload. */
export async function prepareEnrichmentImage(
  file: File,
  deps: PrepareDeps = defaultPrepareDeps,
): Promise<PreparedEnrichmentImage> {
  let source = file
  let pickedBytes: number | undefined
  if (isHeicFile(file)) {
    const converted = await deps.convertHeic(file)
    if (!converted) return { ok: false, error: EVENT_MEDIA_HEIC_FAIL }
    source = converted
    pickedBytes = file.size
  }
  const compressed =
    pickedBytes === undefined ? await deps.compress(source) : await deps.compress(source, { pickedBytes })
  if (!compressed.ok) return { ok: false, error: compressed.error }
  return { ok: true, blob: compressed.blob }
}

/**
 * Prepares the picked files side by side and reports each result in the order
 * the files were picked, as soon as it and every earlier one are ready: the first
 * images show right away, and a slow HEIC never ends up after a later JPEG. A file
 * whose preparation throws gets the image error: nothing was sent yet.
 */
export async function prepareEnrichmentImagesInOrder(
  files: File[],
  onReady: (result: PreparedEnrichmentImage) => void,
  deps: PrepareDeps = defaultPrepareDeps,
): Promise<void> {
  const pending = files.map((file) => prepareOneSafely(file, deps))
  for (const result of pending) {
    onReady(await result)
  }
}

/** Longest wait for one image; a stuck HEIC conversion must not hold the queue. */
export const ENRICHMENT_IMAGE_PREPARE_TIMEOUT_MS = 30_000

async function prepareOneSafely(file: File, deps: PrepareDeps): Promise<PreparedEnrichmentImage> {
  const failed: PreparedEnrichmentImage = {
    ok: false,
    error: isHeicFile(file) ? EVENT_MEDIA_HEIC_FAIL : EVENT_MEDIA_COMPRESS_FAIL,
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const timedOut = new Promise<PreparedEnrichmentImage>((resolve) => {
    timer = setTimeout(() => resolve(failed), ENRICHMENT_IMAGE_PREPARE_TIMEOUT_MS)
  })
  try {
    return await Promise.race([prepareEnrichmentImage(file, deps), timedOut])
  } catch {
    return failed
  } finally {
    clearTimeout(timer)
  }
}

export function enrichmentImageStoragePath(eventId: string, imageId: string): string {
  return `${eventId}/${imageId}.jpg`
}

type UploadDeps = {
  upload: (path: string, blob: Blob) => Promise<boolean>
  remove: (paths: string[]) => Promise<void>
  newId: () => string
}

const defaultUploadDeps: UploadDeps = {
  upload: async (path, blob) => {
    const { error } = await supabase.storage
      .from(ENRICHMENT_IMAGE_BUCKET)
      .upload(path, blob, { contentType: 'image/jpeg', upsert: false })
    return !error
  },
  remove: removeEnrichmentImages,
  newId: () => crypto.randomUUID(),
}

export async function removeEnrichmentImages(paths: string[]): Promise<void> {
  if (paths.length === 0) return
  const { error } = await supabase.storage.from(ENRICHMENT_IMAGE_BUCKET).remove(paths)
  if (error) console.error('[enrichment images] cleanup failed', { count: paths.length, message: error.message })
}

export type UploadEnrichmentResult = { ok: true; paths: string[] } | { ok: false; error: string }

/** Uploads one at a time. On the first failure it removes what it already uploaded. */
export async function uploadEnrichmentImages(
  eventId: string,
  blobs: readonly Blob[],
  deps: UploadDeps = defaultUploadDeps,
): Promise<UploadEnrichmentResult> {
  const uploaded: string[] = []
  for (const blob of blobs) {
    const path = enrichmentImageStoragePath(eventId, deps.newId())
    if (!(await deps.upload(path, blob))) {
      await deps.remove(uploaded)
      return { ok: false, error: EVENT_MEDIA_NETWORK }
    }
    uploaded.push(path)
  }
  return { ok: true, paths: uploaded }
}

type AddEnrichmentOutcome = { ok: true } | { ok: false; message: string }

type SendDeps = UploadDeps & {
  addEnrichment: (
    eventId: string,
    body: string,
    paths: readonly string[],
  ) => Promise<AddEnrichmentOutcome>
}

const defaultSendDeps: SendDeps = {
  ...defaultUploadDeps,
  addEnrichment: async (eventId, body, paths) => {
    const result = await addEventEnrichment(eventId, body, paths)
    return result.ok ? { ok: true } : { ok: false, message: result.error }
  },
}

export type SendEnrichmentInput = { eventId: string; body: string; blobs: readonly Blob[] }
export type SendEnrichmentResult = { ok: true } | { ok: false; error: string }

/** Uploads the images, saves the enrichment, and removes the uploads if the save fails. */
export async function sendEnrichment(
  input: SendEnrichmentInput,
  deps: SendDeps = defaultSendDeps,
): Promise<SendEnrichmentResult> {
  const uploaded = await uploadEnrichmentImages(input.eventId, input.blobs, deps)
  if (!uploaded.ok) return uploaded
  const saved = await deps.addEnrichment(input.eventId, input.body, uploaded.paths)
  if (saved.ok) return { ok: true }
  await deps.remove(uploaded.paths)
  return { ok: false, error: enrichmentSaveError(saved.message) }
}

/** One signed link per path, in the same order; null where a link could not be made. */
export async function signEnrichmentImagePaths(paths: string[]): Promise<(string | null)[]> {
  if (paths.length === 0) return []
  const { data, error } = await supabase.storage
    .from(ENRICHMENT_IMAGE_BUCKET)
    .createSignedUrls(paths, SIGNED_URL_SECONDS)
  if (error || !data) return paths.map(() => null)
  const urlByPath = new Map(data.map((entry) => [entry.path, entry.signedUrl]))
  return paths.map((path) => urlByPath.get(path) ?? null)
}
