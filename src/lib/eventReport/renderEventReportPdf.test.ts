import { readFileSync } from 'node:fs'
import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import type { EventReport, ReportPhoto, ReportSection } from './eventReportModel'
import { renderEventReportPdf, type EventReportAssets } from './renderEventReportPdf'
import { wrapText } from './reportCanvas'

const publicFile = (path: string) => readFileSync(new URL(`../../../public/${path}`, import.meta.url))

const assets: EventReportAssets = {
  fonts: {
    regular: publicFile('fonts/report/report-400.ttf'),
    medium: publicFile('fonts/report/report-500.ttf'),
    semibold: publicFile('fonts/report/report-600.ttf'),
    bold: publicFile('fonts/report/report-700.ttf'),
    brand: publicFile('fonts/report/report-brand.ttf'),
  },
  logoSvg: publicFile('favicon.svg').toString('utf8'),
  unitLogoPng: publicFile('unit-logo.png'),
}

function report(sections: ReportSection[], photos: ReportPhoto[] = []): EventReport {
  return {
    title: 'דוח אירוע 48213',
    subtitle: '20.12.2026 · כביש 4',
    issuedAt: '24.12.2026, 13:30',
    issuedBy: 'מנהל לדוגמה',
    sections,
    photos,
  }
}

const notes = (text: string): ReportSection => ({ kind: 'text', heading: 'הערות', text })

async function pageCount(source: EventReport): Promise<number> {
  const { pdf } = await renderEventReportPdf(source, assets)
  const document = await PDFDocument.load(pdf)
  return document.getPageCount()
}

describe('wrapText', () => {
  const byLength = (text: string) => text.length

  it('breaks between words and keeps typed line breaks', () => {
    expect(wrapText('אחת שתיים שלוש\nארבע', 10, byLength)).toEqual(['אחת שתיים', 'שלוש', 'ארבע'])
  })

  it('splits a word that is longer than the line without losing letters', () => {
    const lines = wrapText('אבגדהוזחטיכל', 5, byLength)
    expect(lines.every((line) => line.length <= 5)).toBe(true)
    expect(lines.join('')).toBe('אבגדהוזחטיכל')
  })
})

describe('renderEventReportPdf', () => {
  it('makes an A4 PDF titled after the report', async () => {
    const { pdf } = await renderEventReportPdf(report([notes('שלום')]), assets)
    const document = await PDFDocument.load(pdf)
    expect(document.getTitle()).toBe('דוח אירוע 48213')
    const { width, height } = document.getPage(0).getSize()
    expect(Math.round(width)).toBe(595)
    expect(Math.round(height)).toBe(842)
  })

  it('continues long text and long tables on more pages', async () => {
    expect(await pageCount(report([notes('שלום')]))).toBe(1)
    expect(await pageCount(report([notes('מילה ארוכה מאוד '.repeat(1500))]))).toBeGreaterThan(2)
    const crew: ReportSection = {
      kind: 'table',
      heading: 'כוננים',
      columns: [{ label: 'שם', width: 1 }, { label: 'או״ק', width: 1 }],
      rows: Array.from({ length: 90 }, (_, index) => [`כונן ${index}`, String(index)]),
    }
    expect(await pageCount(report([crew]))).toBeGreaterThan(2)
  })

  it('starts the photos on a new page and keeps every one of them', async () => {
    const photo = { caption: 'לפני הטיפול', jpeg: publicFile('login-highway.jpg') }
    expect(await pageCount(report([notes('שלום')], [photo]))).toBe(2)
    expect(await pageCount(report([notes('שלום')], Array(20).fill(photo)))).toBeGreaterThan(3)
  })

  it.each([
    ['פינוי 🚗\tסוף\u200f\r\nהרכב (BMW i3)', false],
    ['הנהג Иван', false],
    ['הנהג محمد', true],
    ['10\u201120 רכבים,\u2009ק״מ\u2028סוף', false],
    ['٤ רכבים', true],
  ])('tells when letters could not be printed: %s', async (text, replacedLetters) => {
    expect((await renderEventReportPdf(report([notes(text)]), assets)).replacedLetters).toBe(replacedLetters)
  })
})
