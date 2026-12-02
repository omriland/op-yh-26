import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  DOCUMENTED_EVENT_KM_LABEL,
  documentedEventKmTotal,
  viewerSeesDocumentedEventKm,
  type DocumentedKmRow,
} from './documentedEventKm'
import { responderCardShowsLeadKm } from './responderCard'

const row = (totalKm: number | null, odometer?: { start: number; end: number }): DocumentedKmRow => ({
  total_km: totalKm,
  odometer_start: odometer?.start ?? null,
  odometer_end: odometer?.end ?? null,
})

describe('documentedEventKmTotal', () => {
  it('sums every assigned responder’s stored lead kilometers, including zero', () => {
    expect(documentedEventKmTotal([row(12), row(0), row(8)])).toBe(20)
  })

  it('leaves out a responder whose kilometers are not stored yet', () => {
    expect(documentedEventKmTotal([row(12), row(null), row(8)])).toBe(20)
  })

  it('returns null when nobody has stored kilometers', () => {
    expect(documentedEventKmTotal([])).toBeNull()
    expect(documentedEventKmTotal([row(null), row(null)])).toBeNull()
  })

  it('keeps a stored zero as the total', () => {
    expect(documentedEventKmTotal([row(0), row(null)])).toBe(0)
  })

  it('ignores odometer readings, even when they form a trip', () => {
    expect(
      documentedEventKmTotal([
        row(6, { start: 1000, end: 1100 }),
        row(null, { start: 500, end: 540 }),
      ]),
    ).toBe(6)
  })

  it('ignores a non-number that is not a stored kilometer', () => {
    expect(
      documentedEventKmTotal([
        row(4),
        { total_km: Number.NaN },
        { total_km: Number.POSITIVE_INFINITY },
      ]),
    ).toBe(4)
  })
})

describe('viewerSeesDocumentedEventKm', () => {
  const documented = {
    origin: 'manual' as const,
    ownParticipation: 'done' as const,
    ownTotalKm: 12,
    total: 20,
  }

  it('lets a plain כונן see the event total once their event is in תועדו', () => {
    expect(responderCardShowsLeadKm({ hasLeadRole: false })).toBe(false)
    expect(
      viewerSeesDocumentedEventKm({
        hasLeadRole: false,
        ...documented,
      }),
    ).toBe(true)
  })

  it('lets a plain כונן see a stored zero, which still counts as תועדו', () => {
    expect(
      viewerSeesDocumentedEventKm({
        hasLeadRole: false,
        origin: 'manual',
        ownParticipation: 'done',
        ownTotalKm: 0,
        total: 0,
      }),
    ).toBe(true)
  })

  it('hides the total from a plain כונן while the event is still waiting to be logged', () => {
    expect(
      viewerSeesDocumentedEventKm({
        hasLeadRole: false,
        origin: 'manual',
        ownParticipation: 'done',
        ownTotalKm: null,
        total: 8,
      }),
    ).toBe(false)
    expect(
      viewerSeesDocumentedEventKm({
        hasLeadRole: false,
        origin: 'manual',
        ownParticipation: 'pending',
        ownTotalKm: 12,
        total: 12,
      }),
    ).toBe(false)
  })

  it('hides the total from a plain כונן who is not on the event', () => {
    expect(
      viewerSeesDocumentedEventKm({
        hasLeadRole: false,
        origin: 'manual',
        ownParticipation: null,
        ownTotalKm: null,
        total: 15,
      }),
    ).toBe(false)
  })

  it('shows the total to אחמ״ש and מנהל whenever kilometers are stored', () => {
    expect(
      viewerSeesDocumentedEventKm({
        hasLeadRole: true,
        origin: 'manual',
        ownParticipation: null,
        ownTotalKm: null,
        total: 15,
      }),
    ).toBe(true)
    expect(
      viewerSeesDocumentedEventKm({
        hasLeadRole: true,
        origin: 'manual',
        ownParticipation: 'pending',
        ownTotalKm: null,
        total: 0,
      }),
    ).toBe(true)
  })

  it('hides the row from everyone when nothing is stored', () => {
    expect(
      viewerSeesDocumentedEventKm({
        hasLeadRole: true,
        origin: 'manual',
        ownParticipation: 'done',
        ownTotalKm: null,
        total: null,
      }),
    ).toBe(false)
    expect(
      viewerSeesDocumentedEventKm({
        hasLeadRole: false,
        ...documented,
        total: null,
      }),
    ).toBe(false)
  })

  it('never shows the row on a shift-born event', () => {
    expect(
      viewerSeesDocumentedEventKm({
        hasLeadRole: false,
        ...documented,
        origin: 'shift',
      }),
    ).toBe(false)
    expect(
      viewerSeesDocumentedEventKm({
        hasLeadRole: true,
        origin: 'shift',
        ownParticipation: null,
        ownTotalKm: null,
        total: 40,
      }),
    ).toBe(false)
  })

  it('labels the row סה״כ ק״מ and renders it on the event page behind this gate', () => {
    expect(DOCUMENTED_EVENT_KM_LABEL).toBe('סה״כ ק״מ')
    const source = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), '../pages/EventDetailPage.tsx'),
      'utf8',
    )
    expect(source).toContain('documentedEventKmTotal(event.responders)')
    expect(source).toContain('viewerSeesDocumentedEventKm(')
    expect(source).toContain('label={DOCUMENTED_EVENT_KM_LABEL}')
    expect(source).toContain('formatNumber(documentedKmTotal)')
    expect(source).toContain('responderCardShowsLeadKm({ hasLeadRole: canSeeLeadKm })')
  })
})
