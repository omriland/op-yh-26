import fontkit from '@pdf-lib/fontkit'
import { PDFDocument, rgb, type Color, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib'
import { visualOrder } from './visualOrder'

const POINTS_PER_MM = 72 / 25.4
export const mm = (millimetres: number) => millimetres * POINTS_PER_MM

export const PAGE = {
  width: mm(210),
  height: mm(297),
  marginTop: mm(14),
  marginSide: mm(16),
  marginBottom: mm(19),
}
export const CONTENT = {
  /** Hebrew lines start here. */
  start: PAGE.width - PAGE.marginSide,
  end: PAGE.marginSide,
  width: PAGE.width - 2 * PAGE.marginSide,
}

/** Same values as src/styles/tokens.css. */
export const INK = {
  primary: rgb(0x0f / 255, 0x1b / 255, 0x2d / 255),
  secondary: rgb(0x44 / 255, 0x5a / 255, 0x73 / 255),
  muted: rgb(0x5b / 255, 0x6f / 255, 0x86 / 255),
  navy: rgb(0x18 / 255, 0x2a / 255, 0x47 / 255),
  accent: rgb(0x1d / 255, 0x4e / 255, 0x89 / 255),
  leader: rgb(0x8b / 255, 0x9c / 255, 0xaf / 255),
  hairline: rgb(0xdd / 255, 0xe4 / 255, 0xeb / 255),
  sunken: rgb(0xed / 255, 0xf1 / 255, 0xf5 / 255),
}

export type FontName = 'regular' | 'medium' | 'semibold' | 'bold' | 'brand'
export type FontFiles = Record<FontName, Uint8Array | ArrayBuffer>
export type TextStyle = { font: FontName; size: number; color: Color }

type TextPlacement = TextStyle & {
  /** Distance from the top of the page to the text baseline. */
  baseline: number
  /** Right edge for `start`, left edge for `end`. */
  x: number
  align?: 'start' | 'end'
}

/** An A4 document drawn from the top down, in right-to-left text. */
export class ReportCanvas {
  /** Distance from the top of the current page to the next thing drawn. */
  cursor = PAGE.marginTop
  /** True once a letter the fonts lack, such as an Arabic one, was printed as a question mark. */
  replacedLetters = false
  private page: PDFPage
  private readonly document: PDFDocument
  private readonly fonts: Record<FontName, PDFFont>
  private readonly characters: Record<FontName, Set<number>>

  private constructor(document: PDFDocument, fonts: Record<FontName, PDFFont>) {
    this.document = document
    this.fonts = fonts
    this.characters = mapFonts(fonts, (font) => new Set(font.getCharacterSet()))
    this.page = document.addPage([PAGE.width, PAGE.height])
  }

  static async create(files: FontFiles): Promise<ReportCanvas> {
    const document = await PDFDocument.create()
    document.registerFontkit(fontkit)
    const [regular, medium, semibold, bold, brand] = await Promise.all([
      document.embedFont(files.regular),
      document.embedFont(files.medium),
      document.embedFont(files.semibold),
      document.embedFont(files.bold),
      document.embedFont(files.brand),
    ])
    return new ReportCanvas(document, { regular, medium, semibold, bold, brand })
  }

  setMetadata(title: string, author: string): void {
    this.document.setTitle(title, { showInWindowTitleBar: true })
    this.document.setAuthor(author)
    this.document.setLanguage('he')
  }

  save(): Promise<Uint8Array> {
    return this.document.save()
  }

  startPage(): void {
    this.page = this.document.addPage([PAGE.width, PAGE.height])
    this.cursor = PAGE.marginTop
  }

  /** Runs `draw` on every finished page, for footers that need the page count. */
  onEveryPage(draw: (pageNumber: number, pageCount: number) => void): void {
    const pages = this.document.getPages()
    pages.forEach((page, index) => {
      this.page = page
      draw(index + 1, pages.length)
    })
  }

  hasSpace(height: number): boolean {
    return this.cursor + height <= PAGE.height - PAGE.marginBottom
  }

  /** Moves to a new page when `height` does not fit. Returns whether it moved. */
  ensureSpace(height: number): boolean {
    if (this.hasSpace(height)) return false
    this.startPage()
    return true
  }

  measure(text: string, { font, size }: Pick<TextStyle, 'font' | 'size'>): number {
    return this.fonts[font].widthOfTextAtSize(this.printable(text, font), size)
  }

  wrap(text: string, maxWidth: number, style: Pick<TextStyle, 'font' | 'size'>): string[] {
    return wrapText(this.printable(text, style.font), maxWidth, (line) => this.measure(line, style))
  }

  text(value: string, { font, size, color, baseline, x, align = 'start' }: TextPlacement): void {
    const line = this.printable(value, font)
    this.page.drawText(visualOrder(line), {
      x: align === 'start' ? x - this.measure(line, { font, size }) : x,
      y: PAGE.height - baseline,
      font: this.fonts[font],
      size,
      color,
    })
  }

  rule(options: { top: number; from: number; to: number; thickness: number; color: Color; dotted?: boolean }): void {
    const y = PAGE.height - options.top
    this.page.drawLine({
      start: { x: options.from, y },
      end: { x: options.to, y },
      thickness: options.thickness,
      color: options.color,
      dashArray: options.dotted ? [options.thickness, options.thickness * 2] : undefined,
    })
  }

  band(top: number, height: number, color: Color): void {
    this.page.drawRectangle({
      x: CONTENT.end,
      y: PAGE.height - top - height,
      width: CONTENT.width,
      height,
      color,
    })
  }

  embedPng(png: Uint8Array | ArrayBuffer): Promise<PDFImage> {
    return this.document.embedPng(png)
  }

  embedPhoto(jpeg: Uint8Array): Promise<PDFImage> {
    return this.document.embedJpg(jpeg)
  }

  picture(image: PDFImage, box: { x: number; top: number; width: number; height: number }): void {
    this.page.drawImage(image, {
      x: box.x,
      y: PAGE.height - box.top - box.height,
      width: box.width,
      height: box.height,
    })
  }

  svg(source: string, options: { top: number; right: number; size: number; color: Color }): void {
    const [originX, originY, width] = (source.match(/viewBox="([^"]+)"/)?.[1] ?? '0 0 1 1').split(' ').map(Number)
    const scale = options.size / width
    for (const [, path] of source.matchAll(/<path d="([^"]+)"/g)) {
      this.page.drawSvgPath(path, {
        x: options.right - options.size - originX * scale,
        y: PAGE.height - options.top + originY * scale,
        scale,
        color: options.color,
      })
    }
  }

  /**
   * The fonts cover Hebrew, Latin and Russian. Any other letter, digit or sign becomes a
   * question mark, so a gap in the record is visible. Emoji and invisible marks are dropped.
   */
  private printable(text: string, font: FontName): string {
    const known = this.characters[font]
    return [...plainSpacing(text)]
      .map((character) => {
        if (character === '\n' || known.has(character.codePointAt(0)!)) return character
        if (LEAVES_NO_GAP.test(character)) return ''
        this.replacedLetters = true
        return '?'
      })
      .join('')
  }
}

/** Emoji and their parts, control and direction marks, and marks that sit on another letter. */
const LEAVES_NO_GAP =
  /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\p{Cc}\p{Cf}\p{M}]/u

/** Pasted text brings many kinds of spaces, hyphens and line breaks. */
function plainSpacing(text: string): string {
  return text
    .replace(/\r\n?|[\u2028\u2029]/g, '\n')
    .replace(/[\t\p{Zs}]/gu, ' ')
    .replace(/[\u2010-\u2012\u2212]/g, '-')
}

function mapFonts<T>(fonts: Record<FontName, PDFFont>, read: (font: PDFFont) => T): Record<FontName, T> {
  return {
    regular: read(fonts.regular),
    medium: read(fonts.medium),
    semibold: read(fonts.semibold),
    bold: read(fonts.bold),
    brand: read(fonts.brand),
  }
}

/** Breaks between words. A word wider than the line is split so nothing runs off the page. */
export function wrapText(text: string, maxWidth: number, measure: (text: string) => number): string[] {
  return text.split('\n').flatMap((paragraph) => wrapParagraph(paragraph, maxWidth, measure))
}

function wrapParagraph(paragraph: string, maxWidth: number, measure: (text: string) => number): string[] {
  const lines: string[] = []
  let line = ''
  const words = paragraph.split(/\s+/).filter(Boolean)
  for (const word of words.flatMap((entry) => splitLongWord(entry, maxWidth, measure))) {
    const extended = line ? `${line} ${word}` : word
    if (line && measure(extended) > maxWidth) {
      lines.push(line)
      line = word
    } else {
      line = extended
    }
  }
  return [...lines, line]
}

function splitLongWord(word: string, maxWidth: number, measure: (text: string) => number): string[] {
  if (measure(word) <= maxWidth) return [word]
  const pieces: string[] = []
  let piece = ''
  for (const character of word) {
    if (piece && measure(piece + character) > maxWidth) {
      pieces.push(piece)
      piece = ''
    }
    piece += character
  }
  return [...pieces, piece]
}
