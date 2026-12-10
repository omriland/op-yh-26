import { beforeEach, describe, expect, it, vi } from 'vitest'

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))

vi.mock('./supabase', () => ({ supabase: { rpc } }))

import { CANCELLED_TREATED_BLOCK } from './eventForm'
import {
  cancelShiftEvent,
  canCancelShiftEvent,
  CANCEL_BLOCKED_TREATED_REASON,
  shiftEventCancelControl,
  shiftEventCancelErrorMessage,
  shiftEventListStamp,
} from './shiftEventCancel'

const openEvent = { is_cancelled: false, treated: [] as { quantity?: number }[] }

describe('canCancelShiftEvent', () => {
  it('shows the control for an open event with no treated vehicles', () => {
    expect(canCancelShiftEvent(openEvent, true)).toBe(true)
  })

  it('treats a missing is_cancelled like not cancelled', () => {
    expect(canCancelShiftEvent({ treated: [] }, true)).toBe(true)
  })

  it('treats a null is_cancelled like not cancelled', () => {
    expect(canCancelShiftEvent({ is_cancelled: null, treated: [] }, true)).toBe(true)
  })

  it('counts a treated row with no quantity as zero', () => {
    expect(canCancelShiftEvent({ ...openEvent, treated: [{}] }, true)).toBe(true)
    expect(canCancelShiftEvent({ ...openEvent, treated: [{}, { quantity: 3 }] }, true)).toBe(false)
  })

  it('hides the control when the shift event window is closed', () => {
    expect(canCancelShiftEvent(openEvent, false)).toBe(false)
  })

  it('hides the control for a cancelled event even with no treated vehicles', () => {
    expect(canCancelShiftEvent({ is_cancelled: true, treated: [] }, true)).toBe(false)
  })

  it('hides the control once the event is cancelled', () => {
    expect(canCancelShiftEvent({ ...openEvent, is_cancelled: true }, true)).toBe(false)
  })

  it('hides the control when treated vehicles have a quantity', () => {
    expect(canCancelShiftEvent({ ...openEvent, treated: [{ quantity: 2 }] }, true)).toBe(false)
  })

  it('adds up quantities across rows', () => {
    expect(canCancelShiftEvent({ ...openEvent, treated: [{ quantity: 0 }, { quantity: 1 }] }, true)).toBe(false)
  })

  it('still shows the control when every treated row has quantity zero', () => {
    expect(canCancelShiftEvent({ ...openEvent, treated: [{ quantity: 0 }] }, true)).toBe(true)
  })
})

describe('shiftEventCancelControl', () => {
  it('is enabled for an open event with no treated vehicles', () => {
    expect(shiftEventCancelControl(openEvent, true)).toBe('enabled')
  })

  it('is blocked when only treated vehicles stand in the way', () => {
    expect(shiftEventCancelControl({ ...openEvent, treated: [{ quantity: 2 }] }, true)).toBe('blocked_treated')
  })

  it('is hidden when the window is closed, even with treated vehicles', () => {
    expect(shiftEventCancelControl(openEvent, false)).toBe('hidden')
    expect(shiftEventCancelControl({ ...openEvent, treated: [{ quantity: 2 }] }, false)).toBe('hidden')
  })

  it('is hidden once cancelled, even with treated vehicles', () => {
    expect(shiftEventCancelControl({ is_cancelled: true, treated: [] }, true)).toBe('hidden')
    expect(shiftEventCancelControl({ is_cancelled: true, treated: [{ quantity: 1 }] }, true)).toBe('hidden')
  })

  it('stays enabled when every treated quantity is zero', () => {
    expect(shiftEventCancelControl({ ...openEvent, treated: [{ quantity: 0 }, {}] }, true)).toBe('enabled')
  })

  it('agrees with canCancelShiftEvent', () => {
    for (const treated of [[], [{ quantity: 1 }]]) {
      for (const is_cancelled of [false, true]) {
        for (const open of [false, true]) {
          const event = { is_cancelled, treated }
          expect(shiftEventCancelControl(event, open) === 'enabled').toBe(canCancelShiftEvent(event, open))
        }
      }
    }
  })

  it('gives a short Hebrew reason for the blocked state', () => {
    expect(CANCEL_BLOCKED_TREATED_REASON).toBe('לא ניתן לבטל אירוע שטופלו בו רכבים')
  })
})

describe('shiftEventListStamp', () => {
  const doneSnapshot = {
    status: 'done' as const,
    police_event_id: null,
    treatment_detail: null,
    treatment_notes: null,
    treated_count: 0,
  }

  it('shows בוטל for a cancelled event, even with no treatment detail', () => {
    expect(shiftEventListStamp(doneSnapshot, true).label).toBe('בוטל')
  })

  it('keeps the fill stamp for an event that is not cancelled', () => {
    expect(shiftEventListStamp({ ...doneSnapshot, treatment_detail: 'גרירה' }, false).label).toBe('הושלם')
    expect(shiftEventListStamp(doneSnapshot, undefined).label).toBe('ממתין לתיעוד')
  })
})

describe('cancelShiftEvent', () => {
  beforeEach(() => {
    rpc.mockReset()
  })

  it('calls cancel_shift_event with the event id and reports success', async () => {
    rpc.mockResolvedValue({ data: null, error: null })
    const result = await cancelShiftEvent('ev-1')
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('cancel_shift_event', { p_event_id: 'ev-1' })
    expect(result).toEqual({ ok: true })
  })

  it('maps a closed shift window to a Hebrew message', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'shift_window_closed' } })
    const result = await cancelShiftEvent('ev-1')
    expect(result).toEqual({ ok: false, error: shiftEventCancelErrorMessage('shift_window_closed') })
  })

  it('returns the treated-vehicles block text when the database refuses for treated vehicles', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'treated_vehicles_exist' } })
    expect(await cancelShiftEvent('ev-1')).toEqual({ ok: false, error: CANCELLED_TREATED_BLOCK })
  })

  it('never leaks a raw database message to the person', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'duplicate key value violates constraint x' } })
    const result = await cancelShiftEvent('ev-1')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).not.toContain('duplicate key')
  })

  it('returns a failure instead of throwing when the call rejects', async () => {
    rpc.mockRejectedValue(new Error('network down'))
    const result = await cancelShiftEvent('ev-1')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toMatch(/[\u0590-\u05FF]/)
      expect(result.error).not.toContain('network down')
    }
  })
})

describe('shiftEventCancelErrorMessage', () => {
  const hebrew = /[֐-׿]/

  it.each(['shift_window_closed', 'event_not_found', 'not_authenticated'])(
    'gives a Hebrew message for %s, found inside a longer database message',
    (code) => {
      const message = shiftEventCancelErrorMessage(`ERROR: ${code} (P0001)`)
      expect(message).toMatch(hebrew)
      expect(message).not.toContain(code)
    },
  )

  it('uses the treated-vehicles block text for treated_vehicles_exist', () => {
    expect(shiftEventCancelErrorMessage('treated_vehicles_exist')).toBe(CANCELLED_TREATED_BLOCK)
  })

  it('gives different messages for different known causes', () => {
    const messages = new Set(
      ['shift_window_closed', 'event_not_found', 'not_authenticated'].map(shiftEventCancelErrorMessage),
    )
    expect(messages.size).toBe(3)
  })

  it('falls back to one generic Hebrew message for unknown errors', () => {
    const message = shiftEventCancelErrorMessage('something odd')
    expect(message).toMatch(hebrew)
    expect(message).not.toContain('odd')
  })
})
