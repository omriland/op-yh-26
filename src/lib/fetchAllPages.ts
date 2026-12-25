/** The server returns at most this many rows per request and says nothing about the rest. */
export const FETCH_PAGE_ROWS = 1000

type PageResult<Row> = { data: Row[] | null; error: { message: string } | null }

/** Reads every row of a query. The query needs a fixed order, ending in a unique column. */
export async function fetchAllPages<Row>(
  readPage: (first: number, last: number) => PromiseLike<PageResult<Row>>,
): Promise<Row[]> {
  const rows: Row[] = []
  for (;;) {
    const { data, error } = await readPage(rows.length, rows.length + FETCH_PAGE_ROWS - 1)
    if (error) throw new Error(error.message)
    const page = data ?? []
    rows.push(...page)
    if (page.length < FETCH_PAGE_ROWS) return rows
  }
}
