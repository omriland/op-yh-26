import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { EVENT_MEDIA_MAX_OUTPUT_BYTES } from './compressEventImage'
import {
  ENRICHMENT_ADD_ERROR,
  ENRICHMENT_IMAGES_CAP_ERROR,
  ENRICHMENT_IMAGES_MAX,
} from './eventEnrichments'
import { EVENT_MEDIA_COMPRESS_FAIL, EVENT_MEDIA_HEIC_FAIL, EVENT_MEDIA_NETWORK } from './eventMedia'
import {
  ENRICHMENT_IMAGE_MAX_BYTES,
  ENRICHMENT_IMAGE_PREPARE_TIMEOUT_MS,
  enrichmentImageFileInputAttributes,
  enrichmentImageStoragePath,
  pickEnrichmentImageFiles,
  prepareEnrichmentImage,
  prepareEnrichmentImagesInOrder,
  type PreparedEnrichmentImage,
  sendEnrichment,
  uploadEnrichmentImages,
} from './enrichmentImages'

const MIGRATION = readFileSync(
  new URL('../../supabase/migrations/20261209150000_event_enrichment_images.sql', import.meta.url),
  'utf8',
)

const EVENT_ID = '11111111-2222-3333-4444-555555555555'
const IMAGE_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'

function fakeFile(type: string, name = 'x'): { type: string; name: string } {
  return { type, name }
}

function jpegBlob(label = 'a'): Blob {
  return new Blob([label], { type: 'image/jpeg' })
}

describe('pickEnrichmentImageFiles', () => {
  it('accepts jpeg, png and HEIC by type', () => {
    const files = [fakeFile('image/jpeg'), fakeFile('image/png'), fakeFile('image/heic')]
    const result = pickEnrichmentImageFiles(files, 0)
    expect(result.accepted).toEqual(files)
    expect(result.unsupported).toBe(0)
    expect(result.overCap).toBe(0)
  })

  it('accepts a HEIC file by its name when the type is empty', () => {
    const heic = fakeFile('', 'IMG_1.HEIC')
    expect(pickEnrichmentImageFiles([heic], 0).accepted).toEqual([heic])
  })

  it('rejects videos and pdf files and counts them as unsupported', () => {
    const result = pickEnrichmentImageFiles(
      [fakeFile('video/mp4', 'a.mp4'), fakeFile('application/pdf', 'a.pdf'), fakeFile('image/png')],
      0,
    )
    expect(result.accepted).toHaveLength(1)
    expect(result.unsupported).toBe(2)
    expect(result.overCap).toBe(0)
  })

  it('with 3 chosen and 4 picked accepts 2 and reports 2 over the cap', () => {
    const files = [1, 2, 3, 4].map((n) => fakeFile('image/jpeg', `${n}.jpg`))
    const result = pickEnrichmentImageFiles(files, 3)
    expect(result.accepted.map((f) => f.name)).toEqual(['1.jpg', '2.jpg'])
    expect(result.overCap).toBe(2)
  })

  it('with 5 chosen accepts none', () => {
    const result = pickEnrichmentImageFiles([fakeFile('image/jpeg')], 5)
    expect(result.accepted).toEqual([])
    expect(result.overCap).toBe(1)
  })

  it('does not count unsupported files as over the cap', () => {
    const result = pickEnrichmentImageFiles([fakeFile('video/mp4'), fakeFile('image/jpeg')], 5)
    expect(result.unsupported).toBe(1)
    expect(result.overCap).toBe(1)
  })
})

describe('enrichmentImageFileInputAttributes', () => {
  it('accepts images and HEIC, several at a time', () => {
    expect(enrichmentImageFileInputAttributes).toEqual({
      accept: 'image/*,.heic,.heif',
      multiple: true,
    })
  })
})

describe('enrichmentImageStoragePath', () => {
  it('is <eventId>/<imageId>.jpg', () => {
    expect(enrichmentImageStoragePath(EVENT_ID, IMAGE_ID)).toBe(`${EVENT_ID}/${IMAGE_ID}.jpg`)
  })

  it('matches the insert policy of the migration, and a png path does not', () => {
    const match = MIGRATION.match(/name ~\* '([^']+)'/)
    expect(match).not.toBeNull()
    const policy = new RegExp(match![1], 'i')
    expect(policy.test(enrichmentImageStoragePath(EVENT_ID, IMAGE_ID))).toBe(true)
    expect(policy.test(`${EVENT_ID}/${IMAGE_ID}.png`)).toBe(false)
  })
})

describe('constants against the migration', () => {
  it('byte limit equals the bucket file_size_limit and the compressor output limit', () => {
    const match = MIGRATION.match(/'event-enrichment-images',\s*false,\s*(\d+)/)
    expect(match).not.toBeNull()
    expect(ENRICHMENT_IMAGE_MAX_BYTES).toBe(Number(match![1]))
    expect(ENRICHMENT_IMAGE_MAX_BYTES).toBe(EVENT_MEDIA_MAX_OUTPUT_BYTES)
  })

  it('image cap equals the position upper bound plus one', () => {
    const match = MIGRATION.match(/position smallint not null check \(position between 0 and (\d+)\)/)
    expect(match).not.toBeNull()
    expect(ENRICHMENT_IMAGES_MAX).toBe(Number(match![1]) + 1)
  })
})

describe('prepareEnrichmentImagesInOrder', () => {
  const slowHeic = new File(['1'], 'first.heic', { type: 'image/heic' })
  const fastJpeg = new File(['2'], 'second.jpg', { type: 'image/jpeg' })
  const compressByName = async (file: File) => ({
    ok: true as const,
    blob: jpegBlob(file.name),
    width: 1,
    height: 1,
  })

  it('reports each image in the order picked, holding a fast one back until the earlier ones are ready', async () => {
    let finishHeic: (file: File | null) => void = () => {}
    const convertHeic = vi.fn(
      () => new Promise<File | null>((resolve) => { finishHeic = resolve }),
    )
    const compress = vi.fn(compressByName)
    const reported: PreparedEnrichmentImage[] = []
    const done = prepareEnrichmentImagesInOrder(
      [slowHeic, fastJpeg],
      (result) => reported.push(result),
      { convertHeic, compress },
    )
    await vi.waitFor(() => expect(compress).toHaveBeenCalledWith(fastJpeg))
    expect(reported).toEqual([])
    finishHeic(new File(['c'], 'first.jpg', { type: 'image/jpeg' }))
    await done
    expect(reported).toEqual([
      { ok: true, blob: jpegBlob('first.jpg') },
      { ok: true, blob: jpegBlob('second.jpg') },
    ])
  })

  it('reports the first image without waiting for later ones', async () => {
    let finishHeic: (file: File | null) => void = () => {}
    const convertHeic = vi.fn(
      () => new Promise<File | null>((resolve) => { finishHeic = resolve }),
    )
    const reported: PreparedEnrichmentImage[] = []
    const done = prepareEnrichmentImagesInOrder(
      [fastJpeg, slowHeic],
      (result) => reported.push(result),
      { convertHeic, compress: vi.fn(compressByName) },
    )
    await vi.waitFor(() => expect(reported).toHaveLength(1))
    expect(reported[0]).toEqual({ ok: true, blob: jpegBlob('second.jpg') })
    finishHeic(null)
    await done
    expect(reported[1]).toEqual({ ok: false, error: EVENT_MEDIA_HEIC_FAIL })
  })

  it('gives the image error, not the save error, when preparing a file throws', async () => {
    const compress = vi
      .fn()
      .mockRejectedValueOnce(new Error('decoder crashed'))
      .mockImplementationOnce(compressByName)
    const brokenJpeg = new File(['a'], 'a.jpg', { type: 'image/jpeg' })
    const reported: PreparedEnrichmentImage[] = []
    await prepareEnrichmentImagesInOrder(
      [brokenJpeg, fastJpeg],
      (result) => reported.push(result),
      { convertHeic: vi.fn(), compress },
    )
    expect(reported).toEqual([
      { ok: false, error: EVENT_MEDIA_COMPRESS_FAIL },
      { ok: true, blob: jpegBlob('second.jpg') },
    ])
  })
})

describe('prepareEnrichmentImagesInOrder failures', () => {
  const heic = new File(['h'], 'p.heic', { type: 'image/heic' })
  const jpeg = new File(['j'], 'p.jpg', { type: 'image/jpeg' })
  const compressOk = async () => ({ ok: true as const, blob: jpegBlob('ok'), width: 1, height: 1 })

  it('gives the HEIC message when the HEIC conversion throws', async () => {
    const reported: PreparedEnrichmentImage[] = []
    await prepareEnrichmentImagesInOrder([heic], (result) => reported.push(result), {
      convertHeic: vi.fn().mockRejectedValue(new Error('unsupported variant')),
      compress: vi.fn(compressOk),
    })
    expect(reported).toEqual([{ ok: false, error: EVENT_MEDIA_HEIC_FAIL }])
  })

  it('gives up on an image that never finishes, so the images after it still come', async () => {
    vi.useFakeTimers()
    try {
      const reported: PreparedEnrichmentImage[] = []
      const done = prepareEnrichmentImagesInOrder([heic, jpeg], (result) => reported.push(result), {
        convertHeic: vi.fn(() => new Promise<File | null>(() => {})),
        compress: vi.fn(compressOk),
      })
      await vi.advanceTimersByTimeAsync(ENRICHMENT_IMAGE_PREPARE_TIMEOUT_MS)
      await done
      expect(reported).toEqual([
        { ok: false, error: EVENT_MEDIA_HEIC_FAIL },
        { ok: true, blob: jpegBlob('ok') },
      ])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('prepareEnrichmentImage', () => {
  const heic = new File(['h'], 'p.heic', { type: 'image/heic' })
  const jpeg = new File(['j'], 'p.jpg', { type: 'image/jpeg' })

  it('converts HEIC first, then compresses the converted file', async () => {
    const converted = new File(['c'], 'p.jpg', { type: 'image/jpeg' })
    const out = jpegBlob('out')
    const convertHeic = vi.fn().mockResolvedValue(converted)
    const compress = vi.fn().mockResolvedValue({ ok: true, blob: out, width: 1, height: 1 })
    const result = await prepareEnrichmentImage(heic, { convertHeic, compress })
    expect(convertHeic).toHaveBeenCalledWith(heic)
    expect(compress).toHaveBeenCalledWith(converted, { pickedBytes: heic.size })
    expect(result).toEqual({ ok: true, blob: out })
  })

  it('gives the HEIC error when the conversion fails, without compressing', async () => {
    const convertHeic = vi.fn().mockResolvedValue(null)
    const compress = vi.fn()
    const result = await prepareEnrichmentImage(heic, { convertHeic, compress })
    expect(result).toEqual({ ok: false, error: EVENT_MEDIA_HEIC_FAIL })
    expect(compress).not.toHaveBeenCalled()
  })

  it('skips the conversion for a JPEG', async () => {
    const out = jpegBlob('out')
    const convertHeic = vi.fn()
    const compress = vi.fn().mockResolvedValue({ ok: true, blob: out, width: 1, height: 1 })
    const result = await prepareEnrichmentImage(jpeg, { convertHeic, compress })
    expect(convertHeic).not.toHaveBeenCalled()
    expect(compress).toHaveBeenCalledWith(jpeg)
    expect(result).toEqual({ ok: true, blob: out })
  })

  it('passes a compression error through', async () => {
    const convertHeic = vi.fn()
    const compress = vi.fn().mockResolvedValue({ ok: false, error: 'דחיסה נכשלה' })
    const result = await prepareEnrichmentImage(jpeg, { convertHeic, compress })
    expect(result).toEqual({ ok: false, error: 'דחיסה נכשלה' })
  })
})

describe('uploadEnrichmentImages', () => {
  function makeIds(): () => string {
    let n = 0
    return () => `id${(n += 1)}`
  }

  it('returns the paths in pick order when every upload works', async () => {
    const upload = vi.fn().mockResolvedValue(true)
    const remove = vi.fn().mockResolvedValue(undefined)
    const blobs = [jpegBlob('1'), jpegBlob('2'), jpegBlob('3')]
    const result = await uploadEnrichmentImages('ev', blobs, { upload, remove, newId: makeIds() })
    expect(result).toEqual({ ok: true, paths: ['ev/id1.jpg', 'ev/id2.jpg', 'ev/id3.jpg'] })
    expect(upload.mock.calls.map((call) => call[0])).toEqual(['ev/id1.jpg', 'ev/id2.jpg', 'ev/id3.jpg'])
    expect(upload.mock.calls.map((call) => call[1])).toEqual(blobs)
    expect(remove).not.toHaveBeenCalled()
  })

  // Design: uploads run one at a time and stop at the first failure, so the 4th is never tried.
  it('removes exactly the uploaded paths when the 3rd of 4 fails', async () => {
    const upload = vi.fn(async (path: string) => !path.endsWith('id3.jpg'))
    const remove = vi.fn().mockResolvedValue(undefined)
    const blobs = [jpegBlob('1'), jpegBlob('2'), jpegBlob('3'), jpegBlob('4')]
    const result = await uploadEnrichmentImages('ev', blobs, { upload, remove, newId: makeIds() })
    expect(result.ok).toBe(false)
    expect(upload).toHaveBeenCalledTimes(3)
    expect(upload.mock.calls.map((call) => call[0])).not.toContain('ev/id4.jpg')
    expect(remove).toHaveBeenCalledTimes(1)
    expect([...remove.mock.calls[0][0]].sort()).toEqual(['ev/id1.jpg', 'ev/id2.jpg'])
  })
})

describe('sendEnrichment', () => {
  function makeDeps(overrides: Record<string, unknown> = {}) {
    let n = 0
    return {
      upload: vi.fn().mockResolvedValue(true),
      remove: vi.fn().mockResolvedValue(undefined),
      newId: () => `id${(n += 1)}`,
      addEnrichment: vi.fn().mockResolvedValue({ ok: true }),
      ...overrides,
    }
  }

  it('with no images uploads nothing and sends an empty path list', async () => {
    const deps = makeDeps()
    const result = await sendEnrichment({ eventId: 'ev', body: 'שלום', blobs: [] }, deps)
    expect(result).toEqual({ ok: true })
    expect(deps.upload).not.toHaveBeenCalled()
    expect(deps.addEnrichment).toHaveBeenCalledWith('ev', 'שלום', [])
  })

  it('sends the body and the uploaded paths in order on success, without removing', async () => {
    const deps = makeDeps()
    const result = await sendEnrichment(
      { eventId: 'ev', body: '', blobs: [jpegBlob('1'), jpegBlob('2')] },
      deps,
    )
    expect(result).toEqual({ ok: true })
    expect(deps.addEnrichment).toHaveBeenCalledWith('ev', '', ['ev/id1.jpg', 'ev/id2.jpg'])
    expect(deps.remove).not.toHaveBeenCalled()
  })

  it('never calls the save when an upload fails', async () => {
    const deps = makeDeps({ upload: vi.fn(async (path: string) => !path.endsWith('id2.jpg')) })
    const result = await sendEnrichment(
      { eventId: 'ev', body: 'x', blobs: [jpegBlob('1'), jpegBlob('2')] },
      deps,
    )
    expect(result).toEqual({ ok: false, error: EVENT_MEDIA_NETWORK })
    expect(deps.addEnrichment).not.toHaveBeenCalled()
  })

  // Design: addEnrichment returns the raw server message; sendEnrichment maps it with enrichmentSaveError.
  it('removes every uploaded path and returns the mapped error when the save fails', async () => {
    const deps = makeDeps({
      addEnrichment: vi.fn().mockResolvedValue({ ok: false, message: 'too_many_images' }),
    })
    const result = await sendEnrichment(
      { eventId: 'ev', body: 'x', blobs: [jpegBlob('1'), jpegBlob('2')] },
      deps,
    )
    expect(result).toEqual({ ok: false, error: ENRICHMENT_IMAGES_CAP_ERROR })
    expect(deps.remove).toHaveBeenCalledTimes(1)
    expect([...deps.remove.mock.calls[0][0]].sort()).toEqual(['ev/id1.jpg', 'ev/id2.jpg'])
  })

  it('gives the general add error when the save fails with an unknown message', async () => {
    const deps = makeDeps({
      addEnrichment: vi.fn().mockResolvedValue({ ok: false, message: 'boom' }),
    })
    const result = await sendEnrichment({ eventId: 'ev', body: 'x', blobs: [jpegBlob('1')] }, deps)
    expect(result).toEqual({ ok: false, error: ENRICHMENT_ADD_ERROR })
    expect(deps.remove).toHaveBeenCalledTimes(1)
  })
})
