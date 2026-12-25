import { describe, expect, it, vi } from 'vitest'
import { FETCH_PAGE_ROWS, fetchAllPages } from './fetchAllPages'

function rowsNumbered(size: number) {
  return Array.from({ length: size }, (_, index) => ({ id: `event-${index}` }))
}

/** Answers like the server: never more than one page, whatever is stored. */
function tableOf(size: number) {
  const stored = rowsNumbered(size)
  return vi.fn(async (first: number, last: number) => ({
    data: stored.slice(first, last + 1),
    error: null,
  }))
}

describe('fetchAllPages', () => {
  it('returns every row, once and in order, past the size of one answer', async () => {
    const size = FETCH_PAGE_ROWS * 2 + 5
    const readPage = tableOf(size)
    expect(await fetchAllPages(readPage)).toEqual(rowsNumbered(size))
    expect(readPage).toHaveBeenCalledTimes(3)
  })

  it('asks once when everything fits in one answer', async () => {
    const readPage = tableOf(3)
    expect(await fetchAllPages(readPage)).toEqual(rowsNumbered(3))
    expect(readPage).toHaveBeenCalledTimes(1)
  })

  it('stops after a full last page', async () => {
    expect(await fetchAllPages(tableOf(FETCH_PAGE_ROWS))).toHaveLength(FETCH_PAGE_ROWS)
  })

  it('keeps an event once when a new one pushes it onto the next page', async () => {
    const before = rowsNumbered(FETCH_PAGE_ROWS + 2)
    const after = [{ id: 'new-event' }, ...before]
    const readPage = async (first: number, last: number) => ({
      data: (first === 0 ? before : after).slice(first, last + 1),
      error: null,
    })
    expect(await fetchAllPages(readPage)).toEqual(before)
  })

  it('fails when a later page fails, rather than returning part of the rows', async () => {
    const readPage = async (first: number) =>
      first === 0
        ? { data: rowsNumbered(FETCH_PAGE_ROWS), error: null }
        : { data: null, error: { message: 'offline' } }
    await expect(fetchAllPages(readPage)).rejects.toThrow('offline')
  })
})
