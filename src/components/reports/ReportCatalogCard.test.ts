import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ReportCaseCount } from '../../lib/reports/caseCounts'
import { ReportCatalogCard } from './ReportCatalogCard'

function render(caseCount?: ReportCaseCount): string {
  return renderToStaticMarkup(
    createElement(ReportCatalogCard, {
      id: 'duplicate_events',
      title: 'אירועים כפולים',
      includes: 'תיאור',
      index: 0,
      onOpen: () => undefined,
      caseCount,
    }),
  )
}

const PERIOD = 'ב־90 הימים האחרונים'

describe('ReportCatalogCard case count', () => {
  it('shows the number with the period it covers', () => {
    const html = render({ state: 'ready', count: 7, period: PERIOD })
    expect(html).toContain('7 מקרים')
    expect(html).toContain(PERIOD)
  })

  it('says there are none only when the count is really zero', () => {
    expect(render({ state: 'ready', count: 0, period: PERIOD })).toContain('אין מקרים')
    expect(render({ state: 'loading' })).not.toContain('אין מקרים')
    expect(render({ state: 'failed' })).not.toContain('אין מקרים')
  })

  it('tells loading and failure apart', () => {
    expect(render({ state: 'loading' })).toContain('סופר מקרים…')
    expect(render({ state: 'failed' })).toContain('לא הצלחנו לספור את המקרים')
  })

  it('shows no count line on a report without one', () => {
    expect(render()).not.toContain('report-catalog-card__count')
  })
})
