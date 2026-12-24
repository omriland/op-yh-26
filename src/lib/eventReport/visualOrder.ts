import bidiFactory from 'bidi-js'

const bidi = bidiFactory()

const LEFT_TO_RIGHT_MARK = '\u200e'
/** A plus or minus that opens a number, as in `(+1)`. Without a mark it lands after the digits. */
const LEADING_SIGN = /(^|[\s(])(?=[+-]\d)/g

/**
 * A PDF has no text direction: letters are drawn from the left edge to the right, in the
 * order given. Returns one line of Hebrew in that drawing order, numbers kept readable.
 */
export function visualOrder(text: string): string {
  const line = text.replace(LEADING_SIGN, `$1${LEFT_TO_RIGHT_MARK}`)
  const embedding = bidi.getEmbeddingLevels(line, 'rtl')
  const mirrored = bidi.getMirroredCharactersMap(line, embedding.levels)
  return bidi
    .getReorderedIndices(line, embedding)
    .map((index) => mirrored.get(index) ?? line[index])
    .join('')
    .replaceAll(LEFT_TO_RIGHT_MARK, '')
}
