import { describe, expect, it, vi } from 'vitest'
import { checkAccessWithRetry } from './personalFileAccessCheck'

const wait = () => Promise.resolve()

describe('checkAccessWithRetry', () => {
  it('allows when the first try says yes', async () => {
    const fetchAccess = vi.fn().mockResolvedValue(true)
    expect(await checkAccessWithRetry({ fetchAccess, wait, isActive: () => true })).toBe('allowed')
    expect(fetchAccess).toHaveBeenCalledTimes(1)
  })

  it('retries after a failure and then allows', async () => {
    const fetchAccess = vi.fn().mockRejectedValueOnce(new Error('net')).mockResolvedValue(true)
    expect(await checkAccessWithRetry({ fetchAccess, wait, isActive: () => true })).toBe('allowed')
    expect(fetchAccess).toHaveBeenCalledTimes(2)
  })

  it('gives error, not denied, after 3 failures', async () => {
    const fetchAccess = vi.fn().mockRejectedValue(new Error('net'))
    expect(await checkAccessWithRetry({ fetchAccess, wait, isActive: () => true })).toBe('error')
    expect(fetchAccess).toHaveBeenCalledTimes(3)
  })

  it('gives denied on a confirmed false without retrying', async () => {
    const fetchAccess = vi.fn().mockResolvedValue(false)
    expect(await checkAccessWithRetry({ fetchAccess, wait, isActive: () => true })).toBe('denied')
    expect(fetchAccess).toHaveBeenCalledTimes(1)
  })

  it('stops early when no longer active', async () => {
    const fetchAccess = vi.fn().mockRejectedValue(new Error('net'))
    expect(await checkAccessWithRetry({ fetchAccess, wait, isActive: () => false })).toBe('error')
    expect(fetchAccess).toHaveBeenCalledTimes(1)
  })
})
