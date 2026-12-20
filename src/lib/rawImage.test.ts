import { describe, expect, it } from 'vitest'
import { isRawPhotoFile } from './rawImage'

describe('isRawPhotoFile', () => {
  it('matches DNG by type', () => {
    expect(isRawPhotoFile({ type: 'image/x-adobe-dng', name: 'a' })).toBe(true)
    expect(isRawPhotoFile({ type: 'image/dng', name: 'a' })).toBe(true)
    expect(isRawPhotoFile({ type: 'image/x-dng', name: 'a' })).toBe(true)
  })

  it('matches other camera RAW types', () => {
    expect(isRawPhotoFile({ type: 'image/x-canon-cr2', name: 'a' })).toBe(true)
    expect(isRawPhotoFile({ type: 'image/x-nikon-nef', name: 'a' })).toBe(true)
    expect(isRawPhotoFile({ type: 'image/x-sony-arw', name: 'a' })).toBe(true)
  })

  it('matches by extension when the browser reports no usable type', () => {
    expect(isRawPhotoFile({ type: '', name: '20261101_225500.dng' })).toBe(true)
    expect(isRawPhotoFile({ type: 'application/octet-stream', name: 'IMG_0001.DNG' })).toBe(true)
    expect(isRawPhotoFile({ type: 'image/x-unknown', name: 'shot.arw' })).toBe(true)
  })

  it('leaves normal photos alone, even with an odd name', () => {
    expect(isRawPhotoFile({ type: 'image/jpeg', name: 'a.jpg' })).toBe(false)
    expect(isRawPhotoFile({ type: 'image/jpeg', name: 'scan.raw' })).toBe(false)
    expect(isRawPhotoFile({ type: 'image/heic', name: 'a.heic' })).toBe(false)
    expect(isRawPhotoFile({ type: 'image/png', name: 'a.png' })).toBe(false)
    expect(isRawPhotoFile({ type: 'image/webp', name: 'a.webp' })).toBe(false)
    expect(isRawPhotoFile({ type: 'video/mp4', name: 'clip.mp4' })).toBe(false)
    expect(isRawPhotoFile({ type: '', name: 'notes.txt' })).toBe(false)
    expect(isRawPhotoFile({ type: 'image/jpeg' })).toBe(false)
  })
})
