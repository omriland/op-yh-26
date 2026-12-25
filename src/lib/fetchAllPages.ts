/** The server returns at most this many rows per request and says nothing about the rest. */
export const FETCH_PAGE_ROWS = 1000

type PageResult<Row> = { data: Row[] | null; error: { message: string } | null }

/**
 * Reads every row of a query. The query needs a fixed order, ending in `id`.
 * A row added while the pages are read pushes the others down, so one can arrive twice: it is kept once.
 */
export async function fetchAllPages<Row extends { id: string }>(
  readPage: (first: number, last: number) => PromiseLike<PageResult<Row>>,
): Promise<Row[]> {
  const rowsById = new Map<string, Row>()
  for (let first = 0; ; first += FETCH_PAGE_ROWS) {
    const { data, error } = await readPage(first, first + FETCH_PAGE_ROWS - 1)
    if (error) throw new Error(error.message)
    const page = data ?? []
    for (const row of page) rowsById.set(row.id, row)
    if (page.length < FETCH_PAGE_ROWS) return [...rowsById.values()]
  }
}
