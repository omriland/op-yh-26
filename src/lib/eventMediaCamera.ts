/** True for phones and tablets with Android, in any browser. */
export function isAndroidDevice(userAgent: string): boolean {
  return /Android/i.test(userAgent)
}

/**
 * Opens the phone's camera directly. Used on Android only: since Android 14 its
 * photo picker has no camera, while the iPhone menu offers one by itself.
 * Images only: Android ignores `capture` when the accepted types are mixed.
 */
export const eventMediaCameraInputAttributes = {
  accept: 'image/*',
  capture: 'environment',
} as const
