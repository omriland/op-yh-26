import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ fetchUnitContacts: vi.fn(), onAuthStateChange: vi.fn() }))
vi.mock('../contacts', () => ({ fetchUnitContacts: mocks.fetchUnitContacts }))
vi.mock('../supabase', () => ({ supabase: { auth: { onAuthStateChange: mocks.onAuthStateChange } } }))

const dani = { id: 'dani', full_name: 'דני כהן', callsign: '214', phone: '0501234567', email: 'd@example.com' }

describe('searchContacts', () => {
  let searchContacts: typeof import('./contactDirectory').searchContacts
  beforeEach(async () => {
    vi.resetModules()
    mocks.fetchUnitContacts.mockReset().mockResolvedValue([dani])
    mocks.onAuthStateChange.mockReset()
    ;({ searchContacts } = await import('./contactDirectory'))
  })

  it('reads the contacts once while typing, and again after a minute', async () => {
    expect(await searchContacts(0)).toEqual([dani])
    await searchContacts(59_000)
    expect(mocks.fetchUnitContacts).toHaveBeenCalledTimes(1)
    await searchContacts(61_000)
    expect(mocks.fetchUnitContacts).toHaveBeenCalledTimes(2)
  })

  it('forgets them when another person signs in', async () => {
    await searchContacts(0)
    mocks.onAuthStateChange.mock.calls[0][0]('SIGNED_IN')
    await searchContacts(1)
    expect(mocks.fetchUnitContacts).toHaveBeenCalledTimes(2)
  })

  it('answers with nobody when the read fails, and tries again next time', async () => {
    mocks.fetchUnitContacts.mockRejectedValueOnce(new Error('offline'))
    expect(await searchContacts(0)).toEqual([])
    expect(await searchContacts(1)).toEqual([dani])
  })
})
