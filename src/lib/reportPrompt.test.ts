import { describe, expect, it } from 'vitest'
import { COLUMNS, DIMENSIONS, FILTERS, MEASURES, PERIODS } from '../../supabase/functions/_shared/reportCatalog'
import { buildReportSystemPrompt } from '../../supabase/functions/_shared/reportPrompt'
import { validateReportData } from '../../supabase/functions/_shared/reportQueries'
import type { ReportVocab } from '../../supabase/functions/_shared/reportQueries'

const vocab: ReportVocab = { eventTypes: ['סוג־בדיקה-א', 'סוג־בדיקה-ב'], districts: ['שלוחת־בדיקה'], vehicleKinds: ['רכב־בדיקה'] }
const prompt = buildReportSystemPrompt(vocab)
const line = (start: string) => prompt.split('\n').find((text) => text.startsWith(start)) ?? ''

describe('report system prompt', () => {
  it('offers the lists of the system on the line of each filter', () => {
    expect(line('- type:')).toBe('- type: סוג־בדיקה-א, סוג־בדיקה-ב')
    expect(line('- district:')).toBe('- district: שלוחת־בדיקה')
    expect(line('- road:')).toContain('vehicle_kind: רכב־בדיקה')
  })
  it('follows the lists it is given, and is otherwise the same every time', () => {
    expect(buildReportSystemPrompt(vocab)).toBe(prompt)
    expect(buildReportSystemPrompt({ ...vocab, districts: ['אחרת'] })).toContain('- district: אחרת')
  })
  it('offers every measure under the kind of record it counts', () => {
    const lineOf = { events: line('- על אירועים:'), shifts: line('- על משמרות:'), media: line('- על תמונות וסרטונים:') }
    for (const [id, { label, source }] of Object.entries(MEASURES)) expect(lineOf[source]).toContain(`${id} (${label})`)
  })
  it('offers every division, each only to the measures it fits', () => {
    const groups = [line('- לכל המדדים:'), line('- רק למדדים על אירועים ועל תמונות:'), line('- רק לתמונות:')]
    for (const [id, { label }] of Object.entries(DIMENSIONS)) {
      expect(groups.filter((text) => text.includes(` ${id} (${label})`)), id).toHaveLength(1)
    }
    expect(groups[0]).toContain(' lead (')
    expect(groups[1]).toContain(' district (')
    expect(groups[2]).toContain(' taken_when (')
  })
  it('offers every column of every list on the line of that list', () => {
    for (const [source, columns] of Object.entries(COLUMNS)) {
      const text = line(`- ${source} (`)
      for (const [id, label] of Object.entries(columns)) expect(text, `${source}.${id}`).toContain(`${id} (${label})`)
    }
  })
  it('offers every filter and every period', () => {
    const filters = prompt.slice(prompt.indexOf('\nfilters: '), prompt.indexOf('## הדף'))
    for (const field of Object.keys(FILTERS)) expect(filters, field).toMatch(new RegExp(`\\b${field}\\b`))
    for (const [id, label] of Object.entries(PERIODS)) expect(prompt).toContain(`${id} (${label})`)
  })
  it('offers the map and the gallery, each with the records it is drawn from', () => {
    expect(line('- מפה של אירועים:')).toMatch(/data-chart="map".*rows של events/)
    expect(line('- גלריית תמונות:')).toMatch(/data-chart="gallery".*rows של media/)
  })
  it('gives query examples that the validator accepts as they are', () => {
    const examples = [...prompt.matchAll(/\{"id":[^{}]*\}/g)].map(([text]) => JSON.parse(text))
    expect(examples).toHaveLength(3)
    expect(validateReportData({ queries: examples }, vocab).problems).toEqual([])
  })
})
