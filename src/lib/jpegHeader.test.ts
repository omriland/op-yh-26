import { describe, expect, it } from 'vitest'
import { orientedSize, readJpegInfo, readJpegInfoFromBlob } from './jpegHeader'

function u16(value: number): number[] {
  return [(value >> 8) & 0xff, value & 0xff]
}

function segment(marker: number, body: number[]): number[] {
  return [0xff, marker, ...u16(body.length + 2), ...body]
}

function startOfFrame(width: number, height: number, marker = 0xc0): number[] {
  return segment(marker, [8, ...u16(height), ...u16(width), 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1])
}

function exifOrientation(orientation: number, littleEndian = false): number[] {
  const short = (value: number) => (littleEndian ? [value & 0xff, value >> 8] : u16(value))
  const long = (value: number) =>
    littleEndian ? [value & 0xff, 0, 0, 0] : [0, 0, 0, value & 0xff]
  const tiff = [
    ...(littleEndian ? [0x49, 0x49] : [0x4d, 0x4d]),
    ...short(0x2a),
    ...long(8),
    ...short(1),
    ...short(0x0112),
    ...short(3),
    ...long(1),
    ...short(orientation),
    0,
    0,
    ...long(0),
  ]
  return segment(0xe1, [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff])
}

function jpeg(...segments: number[][]): Uint8Array<ArrayBuffer> {
  return new Uint8Array([0xff, 0xd8, ...segments.flat(), 0xff, 0xda, 0, 2])
}

describe('readJpegInfo', () => {
  it('reads the size of a plain jpeg and assumes upright', () => {
    expect(readJpegInfo(jpeg(startOfFrame(4000, 3000)))).toEqual({
      width: 4000,
      height: 3000,
      orientation: 1,
    })
  })

  it('reads the camera rotation, big endian', () => {
    const info = readJpegInfo(jpeg(exifOrientation(6), startOfFrame(16320, 12240)))
    expect(info).toEqual({ width: 16320, height: 12240, orientation: 6 })
  })

  it('reads the camera rotation, little endian', () => {
    const info = readJpegInfo(jpeg(exifOrientation(8, true), startOfFrame(4000, 3000)))
    expect(info?.orientation).toBe(8)
  })

  it('skips other segments, even a big one, before the frame header', () => {
    const big = segment(0xe2, new Array(60_000).fill(7))
    const app0 = segment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0])
    const info = readJpegInfo(jpeg(app0, exifOrientation(3), big, startOfFrame(8000, 6000, 0xc2)))
    expect(info).toEqual({ width: 8000, height: 6000, orientation: 3 })
  })

  it('does not take the size of a thumbnail inside the camera data', () => {
    const thumbnail = [0xff, 0xd8, ...startOfFrame(160, 120)]
    const exif = segment(0xe1, [
      0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 0, ...thumbnail,
    ])
    expect(readJpegInfo(jpeg(exif, startOfFrame(4000, 3000)))).toEqual({
      width: 4000,
      height: 3000,
      orientation: 1,
    })
  })

  it('treats an unknown rotation value as upright', () => {
    expect(readJpegInfo(jpeg(exifOrientation(99), startOfFrame(400, 300)))?.orientation).toBe(1)
  })

  it('gives null for a file that is not a jpeg', () => {
    expect(readJpegInfo(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]))).toBeNull()
    expect(readJpegInfo(new Uint8Array([]))).toBeNull()
  })

  it('gives null when the header is cut off before the frame header', () => {
    const whole = jpeg(exifOrientation(6), startOfFrame(4000, 3000))
    expect(readJpegInfo(whole.slice(0, 20))).toBeNull()
  })

  it('gives null when the scan starts without a frame header', () => {
    expect(readJpegInfo(jpeg())).toBeNull()
  })

  it('gives null for a frame header with a zero size', () => {
    expect(readJpegInfo(jpeg(startOfFrame(0, 3000)))).toBeNull()
  })
})

describe('orientedSize', () => {
  it('keeps the size when the photo is upright or only mirrored', () => {
    for (const orientation of [1, 2, 3, 4]) {
      expect(orientedSize({ width: 4000, height: 3000, orientation })).toEqual({
        width: 4000,
        height: 3000,
      })
    }
  })

  it('swaps the sides when the camera turned the photo a quarter', () => {
    for (const orientation of [5, 6, 7, 8]) {
      expect(orientedSize({ width: 4000, height: 3000, orientation })).toEqual({
        width: 3000,
        height: 4000,
      })
    }
  })
})

describe('readJpegInfoFromBlob', () => {
  it('reads only the start of the file', async () => {
    const blob = new Blob([jpeg(exifOrientation(6), startOfFrame(4000, 3000)), new Uint8Array(100)])
    expect(await readJpegInfoFromBlob(blob)).toEqual({ width: 4000, height: 3000, orientation: 6 })
  })

  it('gives null for text', async () => {
    expect(await readJpegInfoFromBlob(new Blob(['hello']))).toBeNull()
  })
})
