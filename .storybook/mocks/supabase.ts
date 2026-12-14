// Offline stand-in for src/lib/supabase, used only inside Storybook.
// Reads resolve with empty data. Writes resolve with an error. Nothing ever
// touches the network, so no story can read or change production data.

type MockResult = {
  data: unknown
  error: { message: string; code: string } | null
  count: number | null
}

type QueryState = {
  table: string | null
  isWrite: boolean
  wantsSingleRow: boolean
}

const WRITE_METHODS = new Set(['insert', 'update', 'upsert', 'delete'])
const SINGLE_ROW_METHODS = new Set(['single', 'maybeSingle'])

const OFFLINE_ERROR = {
  message: 'Storybook: שמירה לא זמינה במצב לא מקוון',
  code: 'STORYBOOK_OFFLINE',
}

// Rows a story can plant per table. Filters (eq, gte, ...) are ignored: a
// seeded table answers every read with all of its rows.
const seededTables = new Map<string, unknown[]>()

export function seedMockTables(tables: Record<string, unknown[]>) {
  seededTables.clear()
  for (const [table, rows] of Object.entries(tables)) seededTables.set(table, rows)
}

export function clearMockTables() {
  seededTables.clear()
}

function resolveQuery(state: QueryState): MockResult {
  if (state.isWrite) return { data: null, error: OFFLINE_ERROR, count: null }
  const rows = (state.table && seededTables.get(state.table)) || []
  if (state.wantsSingleRow) return { data: rows[0] ?? null, error: null, count: rows.length }
  return { data: rows, error: null, count: rows.length }
}

// A query is a chain of calls (select, eq, order, ...) that can be awaited.
function createQuery(state: QueryState): unknown {
  const target = () => undefined
  return new Proxy(target, {
    get(_target, property) {
      if (property === 'then') {
        return (onFulfilled: (value: MockResult) => unknown, onRejected?: (reason: unknown) => unknown) =>
          Promise.resolve(resolveQuery(state)).then(onFulfilled, onRejected)
      }
      if (typeof property === 'symbol') return undefined
      return () =>
        createQuery({
          table: state.table,
          isWrite: state.isWrite || WRITE_METHODS.has(property),
          wantsSingleRow: state.wantsSingleRow || SINGLE_ROW_METHODS.has(property),
        })
    },
  })
}

function createTable(table: string) {
  return createQuery({ table, isWrite: false, wantsSingleRow: false })
}

function createChannel() {
  const channel = {
    on: () => channel,
    subscribe: () => channel,
    unsubscribe: async () => 'ok',
    send: async () => 'ok',
  }
  return channel
}

function createStorageBucket() {
  return {
    list: async () => ({ data: [], error: null }),
    download: async () => ({ data: null, error: OFFLINE_ERROR }),
    upload: async () => ({ data: null, error: OFFLINE_ERROR }),
    remove: async () => ({ data: null, error: OFFLINE_ERROR }),
    createSignedUrl: async () => ({ data: null, error: OFFLINE_ERROR }),
    createSignedUrls: async () => ({ data: [], error: null }),
    getPublicUrl: () => ({ data: { publicUrl: '' } }),
  }
}

function createClientMock() {
  return {
    from: (table: string) => createTable(table),
    rpc: () => createQuery({ table: null, isWrite: false, wantsSingleRow: false }),
    functions: {
      invoke: async () => ({ data: null, error: OFFLINE_ERROR }),
    },
    storage: {
      from: () => createStorageBucket(),
    },
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
      signInWithPassword: async () => ({ data: { user: null, session: null }, error: OFFLINE_ERROR }),
      signOut: async () => ({ error: null }),
      updateUser: async () => ({ data: { user: null }, error: OFFLINE_ERROR }),
      resetPasswordForEmail: async () => ({ data: null, error: OFFLINE_ERROR }),
    },
    channel: () => createChannel(),
    removeChannel: async () => 'ok',
    removeAllChannels: async () => [],
  }
}

export const supabase = createClientMock()
export const supabaseAnon = createClientMock()
