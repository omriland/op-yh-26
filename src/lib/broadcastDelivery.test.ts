import { describe, expect, it } from 'vitest'
import {
  countPeopleReached,
  sopranoAcceptedMessage,
} from '../../supabase/functions/_shared/broadcastDelivery'

describe('sopranoAcceptedMessage', () => {
  it('accepts the answer Soprano gives for a message it took', () => {
    expect(sopranoAcceptedMessage('+OK 149400474')).toBe(true)
    expect(sopranoAcceptedMessage('\r\n+OK 149400474\r\n')).toBe(true)
  })

  it('rejects every other answer, including ones that only mention OK', () => {
    for (const body of ['', '   ', '-ERR 12', 'Error: no credit', 'NOT OK', 'x +OK 1', '+OKAY', '<html></html>']) {
      expect(sopranoAcceptedMessage(body), body).toBe(false)
    }
  })
})

describe('countPeopleReached', () => {
  it('leaves out a person whose every message was rejected', () => {
    expect(
      countPeopleReached([
        { userId: 'dana', ok: true },
        { userId: 'yossi', ok: false },
      ]),
    ).toBe(1)
  })

  it('counts a person once when one channel failed and others worked', () => {
    expect(
      countPeopleReached([
        { userId: 'dana', ok: false },
        { userId: 'dana', ok: true },
        { userId: 'dana', ok: true },
      ]),
    ).toBe(1)
  })

  it('is zero when nothing was accepted', () => {
    expect(countPeopleReached([{ userId: 'dana', ok: false }])).toBe(0)
  })
})
