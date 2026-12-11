import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { PersonalFileLabel } from './personalFile'

vi.mock('./supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }))

import { PersonalFileNoteFields } from '../components/personalFile/PersonalFileNoteFields'

function label(
  partial: Pick<PersonalFileLabel, 'id' | 'name_he' | 'sort_order' | 'active'>,
): PersonalFileLabel {
  return { key: partial.id, ...partial }
}

function checkboxRows(html: string): Array<{ name: string; checked: boolean }> {
  const blocks = html.match(/<label class="check-row[\s\S]*?<\/label>/g) ?? []
  return blocks.map((block) => ({
    name: block.match(/class="t-body">([^<]+)/)?.[1] ?? '',
    checked: /<input[^>]*\schecked(?:=""|\s|>)/.test(block),
  }))
}

function renderFields(props: {
  body: string
  labelIds: string[]
  labels: PersonalFileLabel[]
  keptLabelIds: string[]
}): string {
  return renderToStaticMarkup(
    createElement(PersonalFileNoteFields, {
      ...props,
      onBodyChange: () => undefined,
      onLabelChecked: () => undefined,
      onBold: () => undefined,
    }),
  )
}

describe('PersonalFileNoteFields', () => {
  const labels = [
    label({ id: 'other', name_he: 'אחרים', sort_order: 80, active: true }),
    label({ id: 'retired', name_he: 'משמעת', sort_order: 1010, active: false }),
    label({ id: 'appearance', name_he: 'הופעה', sort_order: 10, active: true }),
    label({ id: 'hidden', name_he: 'ציון לשבח', sort_order: 1030, active: false }),
    label({ id: 'safety', name_he: 'בטיחות', sort_order: 30, active: true }),
  ]

  it('shows the checkboxes in order, then the free-text note', () => {
    const html = renderFields({
      body: 'טקסט חופשי',
      labelIds: ['safety'],
      labels,
      keptLabelIds: ['retired'],
    })
    expect(checkboxRows(html)).toEqual([
      { name: 'הופעה', checked: false },
      { name: 'בטיחות', checked: true },
      { name: 'אחרים', checked: false },
      { name: 'משמעת', checked: false },
    ])
    expect(html).not.toContain('ציון לשבח')
    expect(html.indexOf('הערה')).toBeGreaterThan(html.lastIndexOf('משמעת'))
    expect(html.indexOf('<textarea')).toBeGreaterThan(html.lastIndexOf('משמעת'))
  })

  it('still shows the free-text note when there are no checkboxes', () => {
    const html = renderFields({
      body: '',
      labelIds: [],
      labels: [],
      keptLabelIds: [],
    })
    expect(html).not.toContain('check-row')
    expect(html).toContain('הערה')
    expect(html).toContain('<textarea')
  })
})
