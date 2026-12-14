import { describe, expect, it } from 'vitest'
import { EVENT_PERSIST_FAILED, LEAD_NOT_RESPONDER_ERROR, eventPersistFailure } from './eventForm'

describe('eventPersistFailure for the lead-versus-responder rule', () => {
  it('passes the database refusal through in Hebrew', () => {
    expect(
      eventPersistFailure({ code: 'P0001', message: LEAD_NOT_RESPONDER_ERROR }),
    ).toEqual({ error: LEAD_NOT_RESPONDER_ERROR })
  })

  it('keeps the generic save error for other refusals', () => {
    expect(eventPersistFailure({ code: 'P0001', message: 'something else' })).toEqual({
      error: EVENT_PERSIST_FAILED,
    })
  })
})
