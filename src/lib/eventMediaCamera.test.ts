import { describe, expect, it } from 'vitest'
import { eventMediaCameraInputAttributes, isAndroidDevice } from './eventMediaCamera'

const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const ANDROID_SAMSUNG_INTERNET =
  'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36'
const ANDROID_FIREFOX = 'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0'
const ANDROID_TABLET =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.0.0 Mobile/15E148 Safari/604.1'
const MAC_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'
const LINUX_CHROME =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

describe('isAndroidDevice', () => {
  it.each([
    ['Chrome', ANDROID_CHROME],
    ['Samsung Internet', ANDROID_SAMSUNG_INTERNET],
    ['Firefox', ANDROID_FIREFOX],
    ['a tablet', ANDROID_TABLET],
  ])('is true for %s on Android', (_browser, userAgent) => {
    expect(isAndroidDevice(userAgent)).toBe(true)
  })

  it.each([
    ['Safari on iPhone', IPHONE_SAFARI],
    ['Chrome on iPhone', IPHONE_CHROME],
    ['Safari on a Mac', MAC_SAFARI],
    ['Chrome on desktop Linux', LINUX_CHROME],
    ['an empty user agent', ''],
  ])('is false for %s', (_browser, userAgent) => {
    expect(isAndroidDevice(userAgent)).toBe(false)
  })
})

describe('eventMediaCameraInputAttributes', () => {
  it('asks for the back camera', () => {
    expect(eventMediaCameraInputAttributes.capture).toBe('environment')
  })

  it('accepts images only, because Android ignores capture when types are mixed', () => {
    expect(eventMediaCameraInputAttributes.accept).toBe('image/*')
  })
})
