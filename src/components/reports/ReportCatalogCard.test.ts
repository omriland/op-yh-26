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

const PERIOD = 'ב־90 יום'
const FILLED_BOX = 'report-case-count--waiting'

function visibleText(html: string): string {
  return html.replace(/<[^>]*>/g, '')
}

describe('ReportCatalogCard case count', () => {
  it('fills the box when cases wait, with the number and its period', () => {
    const html = render({ state: 'ready', count: 1234, period: PERIOD })
    expect(html).toContain(FILLED_BOX)
    expect(visibleText(html)).toContain(`1,234 לטיפול ${PERIOD}`)
  })

  it('leaves the box unfilled when nothing waits', () => {
    const html = render({ state: 'ready', count: 0, period: PERIOD })
    expect(html).not.toContain(FILLED_BOX)
    expect(visibleText(html)).toContain('אין לטיפול')
  })

  it('never says there is nothing before the count is known', () => {
    expect(render({ state: 'loading' })).toContain('סופר מקרים…')
    expect(render({ state: 'failed' })).toContain('הספירה נכשלה')
    for (const state of ['loading', 'failed'] as const) {
      expect(render({ state })).not.toContain('אין לטיפול')
      expect(render({ state })).not.toContain(FILLED_BOX)
    }
  })

  it('shows no box on a report without a count', () => {
    expect(render()).not.toContain('report-case-count')
  })
})
