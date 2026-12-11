import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const page = readFileSync(resolve(import.meta.dirname, '../pages/ShiftBornFillPage.tsx'), 'utf8')

function squash(text: string): string {
  return text.replace(/\s+/g, ' ')
}

describe('delete button on תיעוד אירוע ממשמרת', () => {
  const source = squash(page)

  it('is shown only when canDeleteFilledShiftEvent allows the viewer', () => {
    expect(source).toContain('const canDeleteEvent = canDeleteFilledShiftEvent(roles)')
    expect(source).toMatch(/\{canDeleteEvent \? \(/)
    expect(source).not.toMatch(/canDeleteEvent = [^;]*(admin|shift_lead)/)
  })

  it('deletes through the existing delete_event call, never a new one', () => {
    expect(source).toMatch(/import \{[^}]*\bdeleteEvent\b[^}]*\} from '\.\.\/lib\/events'/)
    expect(source).toContain('await deleteEvent(eventId)')
    expect(source).not.toContain("rpc('delete_event'")
  })

  it('asks for confirmation with the existing event-delete texts, labelled מחיקה', () => {
    expect(source).toContain('eventDeleteConfirmTitle(')
    expect(source).toContain('eventDeleteConfirmBody(')
    expect(source).toMatch(/>\s*מחיקה\s*<\/Button>/)
  })

  it('leaves the page after a successful delete and shows the server error otherwise', () => {
    expect(source).toMatch(/if \(!result\.ok\) \{ show\(result\.error, 'alert'\)/)
    expect(source).toMatch(/show\('האירוע נמחק', 'done'\) [^}]*onBack\(\)/)
  })

  it('does not wait for the form: the button works on a read-only report too', () => {
    const start = source.indexOf('{canDeleteEvent ? (')
    expect(start).toBeGreaterThan(0)
    const before = source.slice(Math.max(0, start - 200), start)
    expect(before).not.toContain('readOnly ? null')
  })

  it('drops the device copy of the deleted report before leaving', () => {
    expect(source).toMatch(
      /show\('האירוע נמחק', 'done'\) clearFillDraft\(SHIFT_BORN_STASH_SCOPE, eventId\) onBack\(\)/,
    )
  })
})
