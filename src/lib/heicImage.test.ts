import { describe, expect, it } from 'vitest'
import {
  heicHasTooManyPixels,
  heicToJpegFile,
  isHeicFile,
  readHeicSize,
  readHeicSizeFromBlob,
} from './heicImage'

describe('isHeicFile', () => {
  it('matches HEIC and HEIF by type', () => {
    expect(isHeicFile({ type: 'image/heic', name: 'a' })).toBe(true)
    expect(isHeicFile({ type: 'image/heif', name: 'a' })).toBe(true)
    expect(isHeicFile({ type: 'image/heic-sequence', name: 'a' })).toBe(true)
    expect(isHeicFile({ type: 'image/HEIF', name: 'a' })).toBe(true)
  })

  it('matches by extension when the browser reports no image type', () => {
    expect(isHeicFile({ type: '', name: '20261101_225500.heic' })).toBe(true)
    expect(isHeicFile({ type: 'application/octet-stream', name: 'IMG.HEIF' })).toBe(true)
  })

  it('leaves other images alone', () => {
    expect(isHeicFile({ type: 'image/jpeg', name: 'a.jpg' })).toBe(false)
    expect(isHeicFile({ type: 'image/png', name: 'a.heic.png' })).toBe(false)
    expect(isHeicFile({ type: '', name: 'notes.txt' })).toBe(false)
  })
})

describe('heicToJpegFile', () => {
  const heic = new File([new Uint8Array([1, 2, 3])], '20261101_225500.heic', {
    type: 'image/heic',
  })

  it('returns a JPEG file named .jpg', async () => {
    const jpeg = new Blob([new Uint8Array([9, 9])], { type: 'image/jpeg' })
    const file = await heicToJpegFile(heic, async () => jpeg)
    expect(file).not.toBeNull()
    expect(file!.type).toBe('image/jpeg')
    expect(file!.name).toBe('20261101_225500.jpg')
    expect(file!.size).toBe(2)
  })

  it('returns null when the converter fails', async () => {
    const file = await heicToJpegFile(heic, async () => {
      throw new Error('libheif')
    })
    expect(file).toBeNull()
  })

  it('returns null when the converter yields an empty blob', async () => {
    const file = await heicToJpegFile(heic, async () => new Blob([], { type: 'image/jpeg' }))
    expect(file).toBeNull()
  })
})

/** A box the way a HEIC file stores picture sizes: length, "ispe", flags, width, height. */
function ispeBox(width: number, height: number): number[] {
  const bytes = new Uint8Array(20)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, 20)
  bytes.set([0x69, 0x73, 0x70, 0x65], 4)
  view.setUint32(12, width)
  view.setUint32(16, height)
  return Array.from(bytes)
}

function heicBytes(...boxes: number[][]) {
  const ftyp = [0, 0, 0, 16, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0]
  const filler = [0, 0, 0, 8, 0x66, 0x72, 0x65, 0x65]
  return new Uint8Array([...ftyp, ...boxes.flatMap((box) => [...filler, ...box]), ...filler])
}

describe('readHeicSize', () => {
  it('reads the picture size from the ispe box', () => {
    expect(readHeicSize(heicBytes(ispeBox(8064, 6048)))).toEqual({ width: 8064, height: 6048 })
  })

  it('takes the biggest picture when thumbnails and tiles are listed too', () => {
    const bytes = heicBytes(ispeBox(320, 240), ispeBox(12240, 16320), ispeBox(512, 512))
    expect(readHeicSize(bytes)).toEqual({ width: 12240, height: 16320 })
  })

  it('returns null when there is no size box', () => {
    expect(readHeicSize(heicBytes())).toBeNull()
    expect(readHeicSize(new Uint8Array([1, 2, 3]))).toBeNull()
  })

  it('ignores an ispe tag that is not a 20 byte box', () => {
    const odd = ispeBox(9000, 9000)
    odd[3] = 12
    expect(readHeicSize(heicBytes(odd))).toBeNull()
  })

  it('ignores a box with a zero side', () => {
    expect(readHeicSize(heicBytes(ispeBox(0, 4000)))).toBeNull()
  })
})

describe('readHeicSizeFromBlob', () => {
  it('reads the size from the start of a file', async () => {
    const blob = new Blob([heicBytes(ispeBox(4000, 3000))])
    expect(await readHeicSizeFromBlob(blob)).toEqual({ width: 4000, height: 3000 })
  })
})

describe('heicHasTooManyPixels', () => {
  const file = new File([heicBytes(ispeBox(12240, 16320))], 'big.heic', { type: 'image/heic' })

  it('is true above the pixel limit', async () => {
    expect(await heicHasTooManyPixels(file, 100_000_000)).toBe(true)
  })

  it('is false at or under the pixel limit', async () => {
    expect(await heicHasTooManyPixels(file, 12240 * 16320)).toBe(false)
    expect(await heicHasTooManyPixels(file, 300_000_000)).toBe(false)
  })

  it('is false when the size cannot be read, so conversion is still tried', async () => {
    const unknown = new File([new Uint8Array([1, 2, 3])], 'a.heic', { type: 'image/heic' })
    expect(await heicHasTooManyPixels(unknown, 1000)).toBe(false)
    expect(await heicHasTooManyPixels(file, 1000, async () => { throw new Error('slice') })).toBe(false)
  })
})
