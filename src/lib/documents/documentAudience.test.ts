import { describe, expect, it } from 'vitest'
import { userMustSignDocument } from './documentAudience'

const VOLUNTEER = 'user-volunteer'
const OTHER = 'user-other'

describe('userMustSignDocument for a document sent to everyone', () => {
  it('asks a user to sign even though no one is listed', () => {
    expect(userMustSignDocument({ audience_kind: 'everyone' }, VOLUNTEER, [])).toBe(true)
  })
})

describe('userMustSignDocument for a document sent to chosen users', () => {
  const chosen = { audience_kind: 'chosen' } as const

  it('asks a listed user to sign', () => {
    expect(userMustSignDocument(chosen, VOLUNTEER, [OTHER, VOLUNTEER])).toBe(true)
  })

  it('does not ask a user who is not listed', () => {
    expect(userMustSignDocument(chosen, VOLUNTEER, [OTHER])).toBe(false)
  })

  it('does not ask anyone when the list is empty', () => {
    expect(userMustSignDocument(chosen, VOLUNTEER, [])).toBe(false)
  })
})
