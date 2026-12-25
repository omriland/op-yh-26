import { describe, expect, it, vi } from 'vitest'
import { FETCH_PAGE_ROWS, fetchAllPages } from './fetchAllPages'

/** Answers like the server: never more than one page, whatever is stored. */
function tableOf(size: number) {
  const stored = Array.from({ length: size }, (_, index) => index)
  return vi.fn(async (first: number, last: number) => ({
    data: stored.slice(first, last + 1),
    error: null,
  }))
}

describe('fetchAllPages', () => {
  it('returns every row, once and in order, past the size of one answer', async () => {
    const readPage = tableOf(FETCH_PAGE_ROWS * 2 + 5)
    const rows = await fetchAllPages(readPage)
    expect(rows).toEqual(Array.from({ length: FETCH_PAGE_ROWS * 2 + 5 }, (_, index) => index))
    expect(readPage).toHaveBeenCalledTimes(3)
  })

  it('asks once when everything fits in one answer', async () => {
    const readPage = tableOf(3)
    expect(await fetchAllPages(readPage)).toEqual([0, 1, 2])
    expect(readPage).toHaveBeenCalledTimes(1)
  })

  it('stops after a full last page', async () => {
    expect(await fetchAllPages(tableOf(FETCH_PAGE_ROWS))).toHaveLength(FETCH_PAGE_ROWS)
  })

  it('fails when a later page fails, rather than returning part of the rows', async () => {
    const readPage = async (first: number) =>
      first === 0
        ? { data: Array.from({ length: FETCH_PAGE_ROWS }, () => 1), error: null }
        : { data: null, error: { message: 'offline' } }
    await expect(fetchAllPages(readPage)).rejects.toThrow('offline')
  })
})
