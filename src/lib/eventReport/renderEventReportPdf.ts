import type { PDFImage } from 'pdf-lib'
import type { EventReport, ReportEntry, ReportPhoto, ReportRow, ReportSection } from './eventReportModel'
import { CONTENT, INK, PAGE, ReportCanvas, mm, type FontFiles, type TextStyle } from './reportCanvas'

export type EventReportAssets = { fonts: FontFiles; logoSvg: string; unitLogoPng: Uint8Array | ArrayBuffer }
export type RenderedEventReport = { pdf: Uint8Array; replacedLetters: boolean }

type SectionOf<K extends ReportSection['kind']> = Extract<ReportSection, { kind: K }>

const BRAND_NAME = 'אבן דרך'
const UNIT_NAME = 'היחידה הארצית לפינוי צירים (יחפ״צ)'

const STYLE = {
  brand: { font: 'brand', size: 23, color: INK.navy },
  unit: { font: 'medium', size: 9.5, color: INK.secondary },
  metaLabel: { font: 'regular', size: 8.5, color: INK.secondary },
  metaValue: { font: 'medium', size: 8.5, color: INK.primary },
  title: { font: 'bold', size: 21, color: INK.primary },
  subtitle: { font: 'regular', size: 10.5, color: INK.secondary },
  heading: { font: 'semibold', size: 12, color: INK.accent },
  label: { font: 'medium', size: 9, color: INK.secondary },
  ledgerValue: { font: 'medium', size: 10, color: INK.primary },
  body: { font: 'regular', size: 10, color: INK.primary },
  columnLabel: { font: 'medium', size: 8.5, color: INK.secondary },
  cell: { font: 'regular', size: 9.5, color: INK.primary },
  total: { font: 'semibold', size: 9.5, color: INK.primary },
  entryTitle: { font: 'semibold', size: 10.5, color: INK.primary },
  footer: { font: 'medium', size: 8, color: INK.muted },
} satisfies Record<string, TextStyle>

const LINE_HEIGHT = 14.5
/** From the top of a text line to its baseline. */
const BASELINE = 10.5
const HEADING_HEIGHT = mm(9)
const SECTION_GAP = mm(5.5)
const CELL_PADDING = { inline: mm(2.2), block: mm(1.7) }
const TABLE_HEAD_HEIGHT = mm(7)
const LEDGER_COLUMN_GAP = mm(10)
const LEDGER_ROW_PADDING = mm(1)
const LEADER_MIN_WIDTH = mm(9)
const ENTRY_LABEL_WIDTH = mm(30)
const ENTRY_ROW_GAP = mm(0.8)
const ENTRY_GAP = mm(3.5)
const ISSUE_DETAILS_WIDTH = mm(58)
const PHOTO_COLUMN_GAP = mm(6)
const PHOTO_ROW_GAP = mm(6)
const PHOTO_WIDTH = (CONTENT.width - PHOTO_COLUMN_GAP) / 2
const PHOTO_MAX_HEIGHT = mm(100)
const PHOTO_CAPTION_GAP = mm(1.5)

export async function renderEventReportPdf(
  report: EventReport,
  assets: EventReportAssets,
): Promise<RenderedEventReport> {
  const canvas = await ReportCanvas.create(assets.fonts)
  canvas.setMetadata(report.title, BRAND_NAME)
  drawLetterhead(canvas, assets.logoSvg, await canvas.embedPng(assets.unitLogoPng))
  drawTitle(canvas, report)
  for (const section of report.sections) {
    drawSection(canvas, section)
    canvas.cursor += SECTION_GAP
  }
  if (report.photos.length > 0) await drawPhotoPages(canvas, report.photos)
  drawFooters(canvas, report.title)
  return { pdf: await canvas.save(), replacedLetters: canvas.replacedLetters }
}

/** The platform's logo and name open the line, the unit's own logo closes it. */
function drawLetterhead(canvas: ReportCanvas, logoSvg: string, unitLogo: PDFImage): void {
  const top = canvas.cursor
  const logoSize = mm(19)
  canvas.svg(logoSvg, { top, right: CONTENT.start, size: logoSize, color: INK.navy })
  const nameStart = CONTENT.start - logoSize - mm(4)
  canvas.text(BRAND_NAME, { ...STYLE.brand, x: nameStart, baseline: top + mm(9.5) })
  canvas.text(UNIT_NAME, { ...STYLE.unit, x: nameStart, baseline: top + mm(15.5) })

  const unitLogoSize = unitLogo.scaleToFit(CONTENT.width / 3, logoSize)
  canvas.picture(unitLogo, { x: CONTENT.end, top, ...unitLogoSize })

  canvas.cursor = top + logoSize + mm(5)
  drawFullRule(canvas, 1.6, INK.navy)
}

function drawIssueDetails(canvas: ReportCanvas, report: EventReport, top: number): void {
  const issueRows = [
    { label: 'תאריך הפקה', value: report.issuedAt },
    { label: 'הופק על ידי', value: report.issuedBy },
  ]
  const valueWidth = Math.max(...issueRows.map(({ value }) => canvas.measure(value, STYLE.metaValue)))
  issueRows.forEach(({ label, value }, index) => {
    const baseline = top + index * mm(5)
    const valueStart = CONTENT.end + valueWidth
    canvas.text(value, { ...STYLE.metaValue, x: valueStart, baseline })
    canvas.text(label, { ...STYLE.metaLabel, x: valueStart + mm(20), baseline })
  })
}

function drawTitle(canvas: ReportCanvas, report: EventReport): void {
  canvas.cursor += mm(5.5)
  canvas.text(report.title, { ...STYLE.title, x: CONTENT.start, baseline: canvas.cursor + 19 })
  drawIssueDetails(canvas, report, canvas.cursor + 19)
  canvas.cursor += 28
  drawLines(canvas, canvas.wrap(report.subtitle, CONTENT.width - ISSUE_DETAILS_WIDTH, STYLE.subtitle), STYLE.subtitle, CONTENT.start)
  canvas.cursor += mm(4.5)
}

function drawSection(canvas: ReportCanvas, section: ReportSection): void {
  switch (section.kind) {
    case 'ledger':
      return drawLedger(canvas, section)
    case 'table':
      return drawTable(canvas, section)
    case 'entries':
      return drawEntries(canvas, section)
    case 'text':
      return drawText(canvas, section)
  }
}

/** `following` is the height that must stay on the same page as the heading. */
function drawHeading(canvas: ReportCanvas, heading: string, following: number): void {
  canvas.ensureSpace(HEADING_HEIGHT + following)
  canvas.text(heading, { ...STYLE.heading, x: CONTENT.start, baseline: canvas.cursor + 11 })
  canvas.cursor += mm(6.2)
  drawFullRule(canvas, 0.75, INK.accent)
  canvas.cursor += HEADING_HEIGHT - mm(6.2)
}

function drawLedger(canvas: ReportCanvas, { heading, rows }: SectionOf<'ledger'>): void {
  const columnWidth = (CONTENT.width - LEDGER_COLUMN_GAP) / 2
  const cells = rows.map((row) => ({
    row,
    lines: canvas.wrap(row.value, ledgerValueWidth(canvas, row, columnWidth), STYLE.ledgerValue),
  }))
  for (let index = 0; index < cells.length; index += 2) {
    const pair = cells.slice(index, index + 2)
    const height = rowHeight(pair.map(({ lines }) => lines), LEDGER_ROW_PADDING)
    if (index === 0) drawHeading(canvas, heading, height)
    canvas.ensureSpace(height)
    pair.forEach(({ row, lines }, column) => {
      const start = CONTENT.start - column * (columnWidth + LEDGER_COLUMN_GAP)
      drawLedgerCell(canvas, row.label, lines, start, start - columnWidth)
    })
    canvas.cursor += height
  }
}

function rowHeight(cells: string[][], padding: number): number {
  return Math.max(...cells.map((lines) => lines.length)) * LINE_HEIGHT + 2 * padding
}

function ledgerValueWidth(canvas: ReportCanvas, row: ReportRow, columnWidth: number): number {
  return columnWidth - canvas.measure(row.label, STYLE.label) - LEADER_MIN_WIDTH
}

function drawLedgerCell(canvas: ReportCanvas, label: string, lines: string[], start: number, end: number): void {
  const baseline = canvas.cursor + LEDGER_ROW_PADDING + BASELINE
  canvas.text(label, { ...STYLE.label, x: start, baseline })
  lines.forEach((line, index) => {
    canvas.text(line, { ...STYLE.ledgerValue, x: end, align: 'end', baseline: baseline + index * LINE_HEIGHT })
  })
  canvas.rule({
    top: baseline - 1,
    from: end + canvas.measure(lines[0], STYLE.ledgerValue) + mm(2),
    to: start - canvas.measure(label, STYLE.label) - mm(2),
    thickness: 0.7,
    color: INK.leader,
    dotted: true,
  })
}

type TableColumn = SectionOf<'table'>['columns'][number] & { start: number; end: number }

function drawTable(canvas: ReportCanvas, { heading, columns, rows, total }: SectionOf<'table'>): void {
  const placed = placeColumns(columns)
  const wrappedRows = rows.map((cells) =>
    cells.map((cell, index) =>
      canvas.wrap(cell, placed[index].start - placed[index].end - 2 * CELL_PADDING.inline, STYLE.cell),
    ),
  )
  const firstRowHeight = wrappedRows.length > 0 ? rowHeight(wrappedRows[0], CELL_PADDING.block) : 0
  drawHeading(canvas, heading, TABLE_HEAD_HEIGHT + firstRowHeight)
  drawTableHead(canvas, placed)
  for (const wrapped of wrappedRows) {
    const height = rowHeight(wrapped, CELL_PADDING.block)
    if (canvas.ensureSpace(height)) drawTableHead(canvas, placed)
    wrapped.forEach((lines, index) => {
      lines.forEach((line, lineIndex) => {
        const baseline = canvas.cursor + CELL_PADDING.block + BASELINE + lineIndex * LINE_HEIGHT
        drawCell(canvas, line, STYLE.cell, placed[index], baseline)
      })
    })
    canvas.cursor += height
    drawFullRule(canvas, 0.6, INK.hairline)
  }
  if (total) drawTableTotal(canvas, total, placed)
}

function placeColumns(columns: SectionOf<'table'>['columns']): TableColumn[] {
  const shares = columns.reduce((sum, column) => sum + column.width, 0)
  let start = CONTENT.start
  return columns.map((column) => {
    const end = start - (column.width / shares) * CONTENT.width
    const placed = { ...column, start, end }
    start = end
    return placed
  })
}

function drawTableHead(canvas: ReportCanvas, columns: TableColumn[]): void {
  canvas.band(canvas.cursor, TABLE_HEAD_HEIGHT, INK.sunken)
  const baseline = canvas.cursor + TABLE_HEAD_HEIGHT / 2 + 3
  for (const column of columns) drawCell(canvas, column.label, STYLE.columnLabel, column, baseline)
  canvas.cursor += TABLE_HEAD_HEIGHT
}

function drawTableTotal(canvas: ReportCanvas, total: ReportRow, columns: TableColumn[]): void {
  const height = LINE_HEIGHT + 2 * CELL_PADDING.block
  canvas.ensureSpace(height)
  const baseline = canvas.cursor + CELL_PADDING.block + BASELINE
  drawCell(canvas, total.label, STYLE.total, columns[0], baseline)
  drawCell(canvas, total.value, STYLE.total, columns[columns.length - 1], baseline)
  canvas.cursor += height
}

function drawCell(canvas: ReportCanvas, value: string, style: TextStyle, column: TableColumn, baseline: number): void {
  const align = column.numeric ? 'end' : 'start'
  const x = column.numeric ? column.end + CELL_PADDING.inline : column.start - CELL_PADDING.inline
  canvas.text(value, { ...style, x, align, baseline })
}

function drawEntries(canvas: ReportCanvas, { heading, entries }: SectionOf<'entries'>): void {
  const pageBody = PAGE.height - PAGE.marginTop - PAGE.marginBottom - HEADING_HEIGHT
  const keepTogether = (entry: ReportEntry) => {
    const height = entryHeight(canvas, entry)
    return height <= pageBody ? height : 3 * LINE_HEIGHT
  }
  drawHeading(canvas, heading, entries.length > 0 ? keepTogether(entries[0]) : LINE_HEIGHT)
  entries.forEach((entry, index) => {
    if (index > 0) startNextEntry(canvas, keepTogether(entry))
    drawEntry(canvas, entry)
  })
}

function startNextEntry(canvas: ReportCanvas, height: number): void {
  if (canvas.ensureSpace(2 * ENTRY_GAP + height)) return
  canvas.cursor += ENTRY_GAP
  drawFullRule(canvas, 0.6, INK.hairline)
  canvas.cursor += ENTRY_GAP
}

function drawEntry(canvas: ReportCanvas, entry: ReportEntry): void {
  if (entry.title) drawEntryTitle(canvas, entry.title, entry.caption)
  const valueStart = CONTENT.start - ENTRY_LABEL_WIDTH
  for (const { label, value } of entry.rows) {
    canvas.ensureSpace(LINE_HEIGHT)
    canvas.text(label, { ...STYLE.label, x: CONTENT.start, baseline: canvas.cursor + BASELINE })
    drawLines(canvas, entryValueLines(canvas, value), STYLE.body, valueStart)
    canvas.cursor += ENTRY_ROW_GAP
  }
}

function drawEntryTitle(canvas: ReportCanvas, title: string, caption: string | undefined): void {
  const baseline = canvas.cursor + BASELINE
  canvas.text(title, { ...STYLE.entryTitle, x: CONTENT.start, baseline })
  if (caption) {
    const captionStart = CONTENT.start - canvas.measure(title, STYLE.entryTitle) - mm(2)
    canvas.text(caption, { ...STYLE.label, x: captionStart, baseline })
  }
  canvas.cursor += LINE_HEIGHT + mm(1)
}

function entryHeight(canvas: ReportCanvas, entry: ReportEntry): number {
  const titleHeight = entry.title ? LINE_HEIGHT + mm(1) : 0
  return entry.rows.reduce(
    (height, { value }) => height + entryValueLines(canvas, value).length * LINE_HEIGHT + ENTRY_ROW_GAP,
    titleHeight,
  )
}

function entryValueLines(canvas: ReportCanvas, value: string): string[] {
  return canvas.wrap(value, CONTENT.width - ENTRY_LABEL_WIDTH, STYLE.body)
}

function drawText(canvas: ReportCanvas, { heading, text }: SectionOf<'text'>): void {
  drawHeading(canvas, heading, LINE_HEIGHT)
  drawLines(canvas, canvas.wrap(text, CONTENT.width, STYLE.body), STYLE.body, CONTENT.start)
}

function drawLines(canvas: ReportCanvas, lines: string[], style: TextStyle, x: number): void {
  for (const line of lines) {
    canvas.ensureSpace(LINE_HEIGHT)
    canvas.text(line, { ...style, x, baseline: canvas.cursor + BASELINE })
    canvas.cursor += LINE_HEIGHT
  }
}

type PlacedPhoto = { image: PDFImage; width: number; height: number; captionLines: string[] }

/** The photos always open a page of their own, two in a row. */
async function drawPhotoPages(canvas: ReportCanvas, photos: ReportPhoto[]): Promise<void> {
  const placed = await Promise.all(photos.map((photo) => placePhoto(canvas, photo)))
  canvas.startPage()
  drawHeading(canvas, 'תמונות האירוע', LINE_HEIGHT)
  canvas.cursor += mm(2)
  for (let index = 0; index < placed.length; index += 2) {
    drawPhotoRow(canvas, placed.slice(index, index + 2))
  }
}

async function placePhoto(canvas: ReportCanvas, { jpeg, caption }: ReportPhoto): Promise<PlacedPhoto> {
  const image = await canvas.embedPhoto(jpeg)
  const { width, height } = image.scaleToFit(PHOTO_WIDTH, PHOTO_MAX_HEIGHT)
  return { image, width, height, captionLines: canvas.wrap(caption, PHOTO_WIDTH, STYLE.label) }
}

function drawPhotoRow(canvas: ReportCanvas, photos: PlacedPhoto[]): void {
  const pictureHeight = Math.max(...photos.map((photo) => photo.height))
  const captionHeight = Math.max(...photos.map((photo) => photo.captionLines.length)) * LINE_HEIGHT
  const height = pictureHeight + PHOTO_CAPTION_GAP + captionHeight
  canvas.ensureSpace(height)
  photos.forEach((photo, column) => {
    const start = CONTENT.start - column * (PHOTO_WIDTH + PHOTO_COLUMN_GAP)
    canvas.picture(photo.image, {
      x: start - photo.width,
      top: canvas.cursor,
      width: photo.width,
      height: photo.height,
    })
    photo.captionLines.forEach((line, index) => {
      const baseline = canvas.cursor + photo.height + PHOTO_CAPTION_GAP + BASELINE + index * LINE_HEIGHT
      canvas.text(line, { ...STYLE.label, x: start, baseline })
    })
  })
  canvas.cursor += height + PHOTO_ROW_GAP
}

function drawFullRule(canvas: ReportCanvas, thickness: number, color: TextStyle['color']): void {
  canvas.rule({ top: canvas.cursor, from: CONTENT.end, to: CONTENT.start, thickness, color })
}

function drawFooters(canvas: ReportCanvas, title: string): void {
  const top = PAGE.height - PAGE.marginBottom + mm(3)
  canvas.onEveryPage((pageNumber, pageCount) => {
    canvas.rule({ top, from: CONTENT.end, to: CONTENT.start, thickness: 0.6, color: INK.hairline })
    const baseline = top + mm(5)
    canvas.text(`${BRAND_NAME} · ${title}`, { ...STYLE.footer, x: CONTENT.start, baseline })
    canvas.text(`עמוד ${pageNumber} מתוך ${pageCount}`, { ...STYLE.footer, x: CONTENT.end, align: 'end', baseline })
  })
}
