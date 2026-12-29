import { describe, expect, it } from 'vitest'
import { hrefWithReport, reportIdIn, reportLink } from './reportLink'

describe('the link to a saved report', () => {
  it('is read back as the same report', () => {
    expect(reportIdIn(reportLink('https://yahpz.com', 'a1-b2'))).toBe('a1-b2')
  })
  it('names no report on the plain screen or when the name is empty', () => {
    expect(reportIdIn('https://yahpz.com/reports')).toBeNull()
    expect(reportIdIn('https://yahpz.com/reports?report=')).toBeNull()
  })
  it('changes only its own part of the address', () => {
    const opened = hrefWithReport('https://yahpz.com/reports/event-7?x=1#top', 'a1')
    expect(opened).toBe('https://yahpz.com/reports/event-7?x=1&report=a1#top')
    expect(hrefWithReport(opened, null)).toBe('https://yahpz.com/reports/event-7?x=1#top')
  })
})
