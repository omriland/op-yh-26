import { describe, expect, it } from 'vitest'
import {
  EVENT_MEDIA_BAD_TYPE,
  EVENT_MEDIA_COMPRESS_FAIL,
  EVENT_MEDIA_DECODE_FAIL,
  EVENT_MEDIA_HEIC_FAIL,
  EVENT_MEDIA_ORIGINAL_TOO_LARGE,
  EVENT_MEDIA_RAW_UNSUPPORTED,
} from './eventMedia'
import {
  EVENT_MEDIA_MAX_LONG_EDGE,
  EVENT_MEDIA_MAX_ORIGINAL_PIXELS,
  EVENT_MEDIA_MAX_PLAIN_OPEN_PIXELS,
  EVENT_MEDIA_MAX_ORIGINAL_BYTES,
  EVENT_MEDIA_MAX_OUTPUT_BYTES,
  canPreviewOriginal,
  compressEventImage,
  nextJpegQuality,
  rejectOriginalFile,
  targetDimensions,
} from './compressEventImage'

describe('rejectOriginalFile', () => {
  it('rejects empty, video, and oversized files', () => {
    expect(rejectOriginalFile({ type: 'image/jpeg', size: 0 })).toBe(EVENT_MEDIA_BAD_TYPE)
    expect(rejectOriginalFile({ type: 'video/mp4', size: 1000 })).toBe(EVENT_MEDIA_BAD_TYPE)
    expect(rejectOriginalFile({ type: 'application/pdf', size: 1000 })).toBe(EVENT_MEDIA_BAD_TYPE)
    expect(
      rejectOriginalFile({ type: 'image/jpeg', size: EVENT_MEDIA_MAX_ORIGINAL_BYTES + 1 }),
    ).toBe(EVENT_MEDIA_ORIGINAL_TOO_LARGE)
  })

  it('allows photos up to 50 MB and refuses one byte more', () => {
    expect(EVENT_MEDIA_MAX_ORIGINAL_BYTES).toBe(50 * 1024 * 1024)
    expect(
      rejectOriginalFile({ type: 'image/jpeg', size: 50 * 1024 * 1024 }),
    ).toBeNull()
    expect(
      rejectOriginalFile({ type: 'image/jpeg', size: 50 * 1024 * 1024 + 1 }),
    ).toBe(EVENT_MEDIA_ORIGINAL_TOO_LARGE)
  })

  it('takes a 40 MB photo, the size of a 200 MP Galaxy S26 Ultra JPEG', () => {
    expect(rejectOriginalFile({ type: 'image/jpeg', size: 40 * 1024 * 1024 })).toBeNull()
  })

  it('names the 50 MB limit in the refusal', () => {
    expect(EVENT_MEDIA_ORIGINAL_TOO_LARGE).toContain('50MB')
    expect(EVENT_MEDIA_ORIGINAL_TOO_LARGE).not.toContain('30MB')
  })

  it('refuses a RAW file with its own copy, whatever its size', () => {
    expect(
      rejectOriginalFile({ type: 'image/x-adobe-dng', size: 28 * 1024 * 1024, name: 'a.dng' }),
    ).toBe(EVENT_MEDIA_RAW_UNSUPPORTED)
    expect(rejectOriginalFile({ type: 'image/x-adobe-dng', size: 1000 })).toBe(
      EVENT_MEDIA_RAW_UNSUPPORTED,
    )
    expect(
      rejectOriginalFile({ type: 'image/x-adobe-dng', size: 120 * 1024 * 1024, name: 'a.dng' }),
    ).toBe(EVENT_MEDIA_RAW_UNSUPPORTED)
    expect(rejectOriginalFile({ type: '', size: 28 * 1024 * 1024, name: 'IMG_1.DNG' })).toBe(
      EVENT_MEDIA_RAW_UNSUPPORTED,
    )
  })

  it('still checks an empty file first', () => {
    expect(rejectOriginalFile({ type: 'image/x-adobe-dng', size: 0, name: 'a.dng' })).toBe(
      EVENT_MEDIA_BAD_TYPE,
    )
  })

  it('allows jpeg/png/webp/heic under the original cap', () => {
    expect(rejectOriginalFile({ type: 'image/jpeg', size: 1000 })).toBeNull()
    expect(rejectOriginalFile({ type: 'image/png', size: 1000 })).toBeNull()
    expect(rejectOriginalFile({ type: 'image/webp', size: 1000 })).toBeNull()
    expect(rejectOriginalFile({ type: 'image/heic', size: 1000 })).toBeNull()
    expect(rejectOriginalFile({ type: 'image/heif', size: 1000 })).toBeNull()
  })
})

describe('targetDimensions', () => {
  it('never upscales', () => {
    expect(targetDimensions(800, 600)).toEqual({ width: 800, height: 600 })
  })

  it('fits the long edge to 1600', () => {
    expect(targetDimensions(3200, 2400)).toEqual({ width: 1600, height: 1200 })
    expect(targetDimensions(1200, 3200)).toEqual({ width: 600, height: 1600 })
    expect(EVENT_MEDIA_MAX_LONG_EDGE).toBe(1600)
  })
})

describe('nextJpegQuality', () => {
  it('stops when the blob is small enough', () => {
    expect(nextJpegQuality(500_000, 0)).toBeNull()
  })

  it('steps 0.72 → 0.60 → 0.50 then null', () => {
    expect(nextJpegQuality(800_000, 0)).toBe(0.6)
    expect(nextJpegQuality(800_000, 1)).toBe(0.5)
    expect(nextJpegQuality(800_000, 2)).toBeNull()
  })
})

describe('compressEventImage', () => {
  it('returns a jpeg blob from injected decode/encode', async () => {
    const file = new File([new Uint8Array([1, 2, 3, 4])], 'shot.png', { type: 'image/png' })
    const result = await compressEventImage(file, {
      decode: async () => ({ width: 2000, height: 1000 }),
      encode: async (_image, width, height, quality) => {
        expect(width).toBe(1600)
        expect(height).toBe(800)
        expect(quality).toBe(0.72)
        return new Blob([new Uint8Array(100)], { type: 'image/jpeg' })
      },
    })
    expect(result).toEqual({
      ok: true,
      blob: expect.any(Blob),
      width: 1600,
      height: 800,
    })
    if (result.ok) expect(result.blob.type).toBe('image/jpeg')
  })

  it('retries quality until the blob is small enough', async () => {
    const file = new File([new Uint8Array(10)], 'shot.jpg', { type: 'image/jpeg' })
    const qualities: number[] = []
    const result = await compressEventImage(file, {
      decode: async () => ({ width: 800, height: 600 }),
      encode: async (_image, _w, _h, quality) => {
        qualities.push(quality)
        const size = quality === 0.5 ? 100 : 800_000
        return new Blob([new Uint8Array(size)], { type: 'image/jpeg' })
      },
    })
    expect(qualities).toEqual([0.72, 0.6, 0.5])
    expect(result.ok).toBe(true)
  })

  it('fails when the last quality is still over the output cap', async () => {
    const file = new File([new Uint8Array(10)], 'shot.jpg', { type: 'image/jpeg' })
    const result = await compressEventImage(file, {
      decode: async () => ({ width: 800, height: 600 }),
      encode: async () =>
        new Blob([new Uint8Array(EVENT_MEDIA_MAX_OUTPUT_BYTES + 1)], { type: 'image/jpeg' }),
    })
    expect(result).toEqual({ ok: false, error: EVENT_MEDIA_COMPRESS_FAIL })
  })

  it('maps decode failure of a HEIC file to the HEIC copy', async () => {
    const file = new File([new Uint8Array(10)], 'shot.heic', { type: 'image/heic' })
    const result = await compressEventImage(file, {
      decode: async () => {
        throw new Error('decode')
      },
    })
    expect(result).toEqual({ ok: false, error: EVENT_MEDIA_HEIC_FAIL })
  })

  it('gives the too-big-to-open copy when a normal photo cannot be decoded', async () => {
    const file = new File([new Uint8Array(10)], 'shot.jpg', { type: 'image/jpeg' })
    const result = await compressEventImage(file, {
      readSize: async () => null,
      decode: async () => {
        throw new Error('out of memory')
      },
    })
    expect(result).toEqual({ ok: false, error: EVENT_MEDIA_DECODE_FAIL })
  })

  it('checks the size the person picked, not a converted copy', async () => {
    const converted = new File([new Uint8Array(10)], 'shot.jpg', { type: 'image/jpeg' })
    Object.defineProperty(converted, 'size', { value: 55 * 1024 * 1024 })
    const decode = async () => ({ width: 800, height: 600 })
    const encode = async () => new Blob([new Uint8Array(100)], { type: 'image/jpeg' })
    const refused = await compressEventImage(converted, { decode, encode, readSize: async () => null })
    expect(refused).toEqual({ ok: false, error: EVENT_MEDIA_ORIGINAL_TOO_LARGE })
    const accepted = await compressEventImage(converted, {
      decode,
      encode,
      readSize: async () => null,
      pickedBytes: 15 * 1024 * 1024,
    })
    expect(accepted.ok).toBe(true)
    const stillTooBig = await compressEventImage(converted, {
      decode,
      encode,
      pickedBytes: 51 * 1024 * 1024,
    })
    expect(stillTooBig).toEqual({ ok: false, error: EVENT_MEDIA_ORIGINAL_TOO_LARGE })
  })

  it('rejects a video before decode', async () => {
    const file = new File([new Uint8Array(10)], 'clip.mp4', { type: 'video/mp4' })
    const result = await compressEventImage(file)
    expect(result).toEqual({ ok: false, error: EVENT_MEDIA_BAD_TYPE })
  })
})

describe('compressEventImage opens big photos already shrunk', () => {
  const file = new File([new Uint8Array(10)], 'big.jpg', { type: 'image/jpeg' })
  const encode = async () => new Blob([new Uint8Array(100)], { type: 'image/jpeg' })

  it('asks for the 1600 pixel size when the photo is bigger', async () => {
    const asked: unknown[] = []
    const result = await compressEventImage(file, {
      readSize: async () => ({ width: 16320, height: 12240, orientation: 1 }),
      decode: async (_blob, scaleTo) => {
        asked.push(scaleTo)
        return { width: scaleTo?.width ?? 16320, height: scaleTo?.height ?? 12240 }
      },
      encode,
    })
    expect(asked).toEqual([{ width: 1600, height: 1200 }])
    expect(result).toMatchObject({ ok: true, width: 1600, height: 1200 })
  })

  it('asks in the turned-around shape for a photo the camera rotated', async () => {
    const asked: unknown[] = []
    await compressEventImage(file, {
      readSize: async () => ({ width: 4000, height: 3000, orientation: 6 }),
      decode: async (_blob, scaleTo) => {
        asked.push(scaleTo)
        return { width: 1200, height: 1600 }
      },
      encode,
    })
    expect(asked).toEqual([{ width: 1200, height: 1600 }])
  })

  it('opens a photo that is already small without shrinking', async () => {
    const asked: unknown[] = []
    await compressEventImage(file, {
      readSize: async () => ({ width: 1200, height: 900, orientation: 1 }),
      decode: async (_blob, scaleTo) => {
        asked.push(scaleTo)
        return { width: 1200, height: 900 }
      },
      encode,
    })
    expect(asked).toEqual([undefined])
  })

  it('falls back to the plain open when the shrunk open fails', async () => {
    const asked: unknown[] = []
    const result = await compressEventImage(file, {
      readSize: async () => ({ width: 8000, height: 6000, orientation: 1 }),
      decode: async (_blob, scaleTo) => {
        asked.push(scaleTo)
        if (scaleTo) throw new Error('resize not supported')
        return { width: 8000, height: 6000 }
      },
      encode,
    })
    expect(asked).toEqual([{ width: 1600, height: 1200 }, undefined])
    expect(result).toMatchObject({ ok: true, width: 1600, height: 1200 })
  })

  it('does not open a huge photo in full when the shrunk open fails', async () => {
    const asked: unknown[] = []
    const result = await compressEventImage(file, {
      readSize: async () => ({ width: 16320, height: 12240, orientation: 1 }),
      decode: async (_blob, scaleTo) => {
        asked.push(scaleTo)
        throw new Error('out of memory')
      },
      encode,
    })
    expect(asked).toEqual([{ width: 1600, height: 1200 }])
    expect(result).toEqual({ ok: false, error: EVENT_MEDIA_DECODE_FAIL })
  })

  it('still opens a 48 MP photo in full when the shrunk open fails', async () => {
    const asked: unknown[] = []
    const result = await compressEventImage(file, {
      readSize: async () => ({
        width: 8000,
        height: EVENT_MEDIA_MAX_PLAIN_OPEN_PIXELS / 8000,
        orientation: 1,
      }),
      decode: async (_blob, scaleTo) => {
        asked.push(scaleTo)
        if (scaleTo) throw new Error('resize not supported')
        return { width: 8000, height: 6000 }
      },
      encode,
    })
    expect(asked).toEqual([{ width: 1600, height: 1200 }, undefined])
    expect(result.ok).toBe(true)
  })

  it('opens plainly when the header cannot be read', async () => {
    const asked: unknown[] = []
    await compressEventImage(file, {
      readSize: async () => {
        throw new Error('slice')
      },
      decode: async (_blob, scaleTo) => {
        asked.push(scaleTo)
        return { width: 3000, height: 2000 }
      },
      encode,
    })
    expect(asked).toEqual([undefined])
  })

  it('closes the opened picture when it is done', async () => {
    let closed = 0
    await compressEventImage(file, {
      readSize: async () => null,
      decode: async () => ({ width: 800, height: 600, close: () => (closed += 1) }),
      encode,
    })
    expect(closed).toBe(1)
  })
})

describe('compressEventImage refuses what no phone browser should open', () => {
  const encode = async () => new Blob([new Uint8Array(100)], { type: 'image/jpeg' })

  it('refuses a RAW file before opening it', async () => {
    const dng = new File([new Uint8Array(10)], 'shot.dng', { type: 'image/x-adobe-dng' })
    let opened = 0
    const result = await compressEventImage(dng, {
      readSize: async () => null,
      decode: async () => {
        opened += 1
        return { width: 800, height: 600 }
      },
      encode,
    })
    expect(result).toEqual({ ok: false, error: EVENT_MEDIA_RAW_UNSUPPORTED })
    expect(opened).toBe(0)
  })

  it('takes a 200 MP photo and opens it already shrunk', async () => {
    const file = new File([new Uint8Array(10)], 's26.jpg', { type: 'image/jpeg' })
    expect(12240 * 16320).toBeLessThanOrEqual(EVENT_MEDIA_MAX_ORIGINAL_PIXELS)
    expect(16320 * 12288).toBeLessThanOrEqual(EVENT_MEDIA_MAX_ORIGINAL_PIXELS)
    const asked: unknown[] = []
    const result = await compressEventImage(file, {
      readSize: async () => ({ width: 12240, height: 16320, orientation: 1 }),
      decode: async (_blob, scaleTo) => {
        asked.push(scaleTo)
        return { width: scaleTo?.width ?? 0, height: scaleTo?.height ?? 0 }
      },
      encode,
    })
    expect(asked).toEqual([{ width: 1200, height: 1600 }])
    expect(result.ok).toBe(true)
  })

  it('refuses a picture with more pixels than the limit without opening it', async () => {
    const file = new File([new Uint8Array(10)], 'huge.jpg', { type: 'image/jpeg' })
    let opened = 0
    const result = await compressEventImage(file, {
      readSize: async () => ({
        width: 16384,
        height: Math.floor(EVENT_MEDIA_MAX_ORIGINAL_PIXELS / 16384) + 1,
        orientation: 1,
      }),
      decode: async () => {
        opened += 1
        return { width: 800, height: 600 }
      },
      encode,
    })
    expect(result).toEqual({ ok: false, error: EVENT_MEDIA_DECODE_FAIL })
    expect(opened).toBe(0)
  })

  it('refuses a rotated picture by its pixel count too', async () => {
    const file = new File([new Uint8Array(10)], 'huge.jpg', { type: 'image/jpeg' })
    const result = await compressEventImage(file, {
      readSize: async () => ({ width: 20000, height: 12000, orientation: 6 }),
      decode: async () => ({ width: 800, height: 600 }),
      encode,
    })
    expect(result).toEqual({ ok: false, error: EVENT_MEDIA_DECODE_FAIL })
  })
})

describe('canPreviewOriginal', () => {
  it('shows the picked photo when it is small or its size is unknown', () => {
    expect(canPreviewOriginal(null)).toBe(true)
    expect(canPreviewOriginal({ width: 4000, height: 3000, orientation: 1 })).toBe(true)
    expect(
      canPreviewOriginal({
        width: 8000,
        height: EVENT_MEDIA_MAX_PLAIN_OPEN_PIXELS / 8000,
        orientation: 1,
      }),
    ).toBe(true)
  })

  it('skips the preview of a photo too big to draw safely', () => {
    expect(canPreviewOriginal({ width: 12240, height: 16320, orientation: 1 })).toBe(false)
    expect(canPreviewOriginal({ width: 8001, height: 6001, orientation: 6 })).toBe(false)
  })
})
