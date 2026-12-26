/**
 * The file input for choosing event media. It has no `capture` attribute: that
 * would force the camera and hide the gallery. The iPhone menu offers taking a
 * photo as well; Android's picker shows only the gallery, so there a second
 * input opens the camera (see eventMediaCamera.ts).
 * `.heic,.heif` lets desktop pickers show HEIC photos where the OS has no
 * image type for them.
 */
export const eventMediaFileInputAttributes = {
  accept: 'image/*,.heic,.heif,video/mp4,video/quicktime,video/webm',
  multiple: true,
} as const
