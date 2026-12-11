import { readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  EMPTY_SHIFT_EVENT_COMPLETED,
  EMPTY_SHIFT_EVENT_NOT_EMPTY,
  EMPTY_SHIFT_EVENT_NOT_LIVE,
  EMPTY_SHIFT_EVENT_NO_PERMISSION,
  EMPTY_SHIFT_EVENT_OTHER_LEAD,
  EMPTY_SHIFT_EVENT_WINDOW_CLOSED,
  emptyShiftEventDeleteError,
  type EmptyShiftEventDeleteInput,
} from './emptyShiftEventDelete'

const migrationsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../supabase/migrations')

function crewOnShift(over: Partial<EmptyShiftEventDeleteInput> = {}): EmptyShiftEventDeleteInput {
  return {
    signedIn: true,
    eventFound: true,
    origin: 'shift',
    shiftFound: true,
    liveShift: true,
    admin: false,
    superAdmin: false,
    shiftManager: false,
    shiftLead: false,
    assignedToShift: true,
    ownsShift: false,
    window: 'open',
    done: false,
    empty: true,
    ...over,
  }
}

function latestDeleteEmptyShiftEvent(): string {
  const marker = 'create or replace function public.delete_empty_shift_event'
  const all = readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => readFileSync(resolve(migrationsDir, name), 'utf8'))
    .join('\n')
  const start = all.lastIndexOf(marker)
  const end = all.indexOf('$$;', start)
  return all.slice(start, end)
}

describe('emptyShiftEventDeleteError', () => {
  it('lets a person on the shift delete an empty event of that shift', () => {
    expect(emptyShiftEventDeleteError(crewOnShift())).toBeNull()
  })

  it('lets a shift lead who is on the crew delete an empty event they do not lead', () => {
    expect(
      emptyShiftEventDeleteError(crewOnShift({ shiftLead: true, ownsShift: false })),
    ).toBeNull()
  })

  it('lets the shift lead delete an empty event even when they are not on the crew list', () => {
    expect(
      emptyShiftEventDeleteError(
        crewOnShift({ shiftLead: true, ownsShift: true, assignedToShift: false, window: 'closed' }),
      ),
    ).toBeNull()
  })

  it('lets an admin delete an empty shift event on a shift they do not lead', () => {
    expect(
      emptyShiftEventDeleteError(
        crewOnShift({ admin: true, assignedToShift: false, ownsShift: false }),
      ),
    ).toBeNull()
  })

  it('lets a מנהל משמרות delete an empty event of a shift they neither lead nor are on', () => {
    expect(
      emptyShiftEventDeleteError(
        crewOnShift({
          shiftManager: true,
          shiftLead: true,
          assignedToShift: false,
          ownsShift: false,
        }),
      ),
    ).toBeNull()
  })

  it('refuses the same delete for a plain אחמ״ש, so the client and the server agree', () => {
    expect(
      emptyShiftEventDeleteError(
        crewOnShift({ shiftLead: true, assignedToShift: false, ownsShift: false }),
      ),
    ).toBe(EMPTY_SHIFT_EVENT_OTHER_LEAD)
  })

  it('still refuses a filled event for a מנהל משמרות', () => {
    expect(
      emptyShiftEventDeleteError(
        crewOnShift({ shiftManager: true, shiftLead: true, assignedToShift: false, empty: false }),
      ),
    ).toBe(EMPTY_SHIFT_EVENT_NOT_EMPTY)
  })

  it('refuses an event that is not empty, including for a lead on the shift', () => {
    expect(emptyShiftEventDeleteError(crewOnShift({ empty: false }))).toBe(
      EMPTY_SHIFT_EVENT_NOT_EMPTY,
    )
    expect(
      emptyShiftEventDeleteError(crewOnShift({ shiftLead: true, empty: false })),
    ).toBe(EMPTY_SHIFT_EVENT_NOT_EMPTY)
    expect(
      emptyShiftEventDeleteError(crewOnShift({ admin: true, empty: false })),
    ).toBe(EMPTY_SHIFT_EVENT_NOT_EMPTY)
  })

  it('refuses a shift lead who is not on the shift and does not lead it', () => {
    expect(
      emptyShiftEventDeleteError(
        crewOnShift({ shiftLead: true, assignedToShift: false, ownsShift: false }),
      ),
    ).toBe(EMPTY_SHIFT_EVENT_OTHER_LEAD)
  })

  it('refuses an event that does not belong to a live shift', () => {
    expect(emptyShiftEventDeleteError(crewOnShift({ origin: 'manual' }))).toBe(
      EMPTY_SHIFT_EVENT_NOT_LIVE,
    )
    expect(emptyShiftEventDeleteError(crewOnShift({ shiftFound: false }))).toBe(
      EMPTY_SHIFT_EVENT_NOT_LIVE,
    )
    expect(emptyShiftEventDeleteError(crewOnShift({ liveShift: false }))).toBe(
      EMPTY_SHIFT_EVENT_NOT_LIVE,
    )
  })

  it('refuses someone who is not on the shift', () => {
    expect(emptyShiftEventDeleteError(crewOnShift({ assignedToShift: false }))).toBe(
      EMPTY_SHIFT_EVENT_NO_PERMISSION,
    )
    expect(emptyShiftEventDeleteError(crewOnShift({ signedIn: false }))).toBe(
      EMPTY_SHIFT_EVENT_NO_PERMISSION,
    )
  })

  it('refuses crew a completed event, and a closed window', () => {
    expect(emptyShiftEventDeleteError(crewOnShift({ done: true }))).toBe(EMPTY_SHIFT_EVENT_COMPLETED)
    expect(emptyShiftEventDeleteError(crewOnShift({ window: 'closed' }))).toBe(
      EMPTY_SHIFT_EVENT_WINDOW_CLOSED,
    )
  })

  it('still lets a shift lead on the crew delete an empty event after the window closes', () => {
    expect(
      emptyShiftEventDeleteError(
        crewOnShift({ shiftLead: true, window: 'closed', done: true }),
      ),
    ).toBeNull()
  })
})

describe('delete_empty_shift_event', () => {
  const fn = latestDeleteEmptyShiftEvent()

  it('skips the other-lead refusal when the caller is on the shift', () => {
    const otherLead = fn.slice(fn.indexOf("has_role(auth.uid(), 'shift_lead')"))
    const block = otherLead.slice(0, otherLead.indexOf('raise exception'))
    expect(block).toContain('not public.is_assigned_to_shift(v_shift.id)')
    expect(block).toContain('v_shift.shift_lead_id is distinct from auth.uid()')
    expect(fn).toContain(EMPTY_SHIFT_EVENT_OTHER_LEAD)
  })

  it('still deletes only an empty event that belongs to a live shift', () => {
    expect(fn).toContain("v_event.origin is distinct from 'shift'")
    expect(fn).toContain('v_shift.starts_at is null')
    expect(fn).toContain('not public.shift_born_event_is_empty(p_event_id)')
    expect(fn).toContain(EMPTY_SHIFT_EVENT_NOT_EMPTY)
    const emptyCheck = fn.indexOf('shift_born_event_is_empty')
    const deletion = fn.indexOf('delete from public.events')
    expect(emptyCheck).toBeGreaterThan(0)
    expect(deletion).toBeGreaterThan(emptyCheck)
  })
})
