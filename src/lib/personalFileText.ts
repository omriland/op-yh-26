const BOLD_MARKER = '**'

export type BoldSegment = { text: string; bold: boolean }
export type BoldSelection = { text: string; start: number; end: number }

/** Splits text on paired ** markers. An unmatched marker stays literal text. */
export function parseBoldSegments(text: string): BoldSegment[] {
  const segments: BoldSegment[] = []
  let position = 0

  while (position < text.length) {
    const open = text.indexOf(BOLD_MARKER, position)
    const close = open === -1 ? -1 : text.indexOf(BOLD_MARKER, open + BOLD_MARKER.length)
    if (close === -1) {
      segments.push({ text: text.slice(position), bold: false })
      break
    }
    if (open > position) segments.push({ text: text.slice(position, open), bold: false })
    const boldText = text.slice(open + BOLD_MARKER.length, close)
    if (boldText) segments.push({ text: boldText, bold: true })
    position = close + BOLD_MARKER.length
  }

  return segments
}

function isSelectionWrapped(text: string, start: number, end: number): boolean {
  const before = text.slice(start - BOLD_MARKER.length, start)
  const after = text.slice(end, end + BOLD_MARKER.length)
  return start >= BOLD_MARKER.length && before === BOLD_MARKER && after === BOLD_MARKER
}

/** Adds ** markers around the selection, or removes them when already there. */
export function toggleBoldAtSelection(text: string, start: number, end: number): BoldSelection {
  const size = BOLD_MARKER.length
  if (isSelectionWrapped(text, start, end)) {
    return {
      text: text.slice(0, start - size) + text.slice(start, end) + text.slice(end + size),
      start: start - size,
      end: end - size,
    }
  }
  return {
    text: text.slice(0, start) + BOLD_MARKER + text.slice(start, end) + BOLD_MARKER + text.slice(end),
    start: start + size,
    end: end + size,
  }
}
