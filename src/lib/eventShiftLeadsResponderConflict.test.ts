import { describe, expect, it } from 'vitest'
import { newResponderLeadConflicts } from './eventShiftLeads'

const base = {
  mainLeadId: 'main',
  secondaryLeadIds: ['second'],
  editorBecomesLead: null,
  previousResponderIds: [] as string[],
  responderIds: [] as string[],
}

describe('newResponderLeadConflicts', () => {
  it('flags a newly added main lead and secondary lead', () => {
    const result = newResponderLeadConflicts({ ...base, responderIds: ['main', 'second', 'plain'] })
    expect(result).toEqual(['main', 'second'])
  })

  it('flags an editor who a save would turn into a locked secondary', () => {
    const result = newResponderLeadConflicts({
      ...base,
      editorBecomesLead: 'editor',
      responderIds: ['editor'],
    })
    expect(result).toEqual(['editor'])
  })

  it('lets an old row that already breaks the rule save', () => {
    const result = newResponderLeadConflicts({
      ...base,
      previousResponderIds: ['second'],
      responderIds: ['second', 'plain'],
    })
    expect(result).toEqual([])
  })

  it('finds nothing when no responder is a lead', () => {
    expect(newResponderLeadConflicts({ ...base, responderIds: ['plain'] })).toEqual([])
  })
})
