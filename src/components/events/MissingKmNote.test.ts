import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MissingKmNote } from './MissingKmNote'

function render(props: { count: number | null; listOpen: boolean }): string {
  return renderToStaticMarkup(createElement(MissingKmNote, { ...props, onToggle: () => undefined }))
}

/** The label of each button, tags stripped: one entry means the note has one button. */
function buttonLabels(html: string): string[] {
  return html
    .split('<button')
    .slice(1)
    .map((part) => `<${part.split('</button>')[0]}`.replace(/<[^>]*>/g, '').trim())
}

describe('MissingKmNote', () => {
  it('warns with the count and offers only the way into the short list', () => {
    const html = render({ count: 4, listOpen: false })
    expect(html).toContain('לא הזנת ק״מ ב-4 אירועים')
    expect(buttonLabels(html)).toEqual(['הצגת האירועים'])
  })

  it('names what the short list shows and offers only the way back', () => {
    const html = render({ count: 4, listOpen: true })
    expect(html).toContain('מוצגים 4 אירועים שחסר בהם ק״מ')
    expect(buttonLabels(html)).toEqual(['חזרה לכל האירועים'])
  })

  it('keeps the way back when the events could not be read', () => {
    const html = render({ count: null, listOpen: true })
    expect(buttonLabels(html)).toEqual(['חזרה לכל האירועים'])
    expect(html).not.toContain('null')
  })
})
