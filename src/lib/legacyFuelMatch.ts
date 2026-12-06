/**
 * Links records from the old fuel system to Yahpaz profiles. Pure logic: the
 * CLI in scripts/legacy-fuel/ reads the files and writes the SQL.
 */

export type LegacyFuelRecord = {
  callsign: string
  fullName: string
  balanceKm: number
}

export type LegacyFuelProfile = {
  id: string
  full_name: string | null
  callsign: string | null
  active: boolean
}

export type MatchedRecord = { record: LegacyFuelRecord; responderId: string; by: 'callsign' | 'name' }
export type CallsignChangedRecord = { record: LegacyFuelRecord; responderId: string; profileCallsign: string | null }
export type AmbiguousRecord = { record: LegacyFuelRecord; candidateIds: string[] }

export type LegacyFuelMatchResult = {
  matched: MatchedRecord[]
  callsignChanged: CallsignChangedRecord[]
  ambiguous: AmbiguousRecord[]
  unmatched: LegacyFuelRecord[]
}

export type LegacyBalanceRow = { responderId: string; balanceKm: number; legacyCallsign: string }

const NIKUD = /[֑-ׇ]/g
const QUOTE_MARKS = /['"`´‘’‚‛“”„‟׳״]/g

/** Trim, collapse spaces, drop nikud and geresh/gershayim/quote marks. */
export function normaliseHebrewName(name: string): string {
  return name.normalize('NFC').replace(NIKUD, '').replace(QUOTE_MARKS, '').replace(/\s+/g, ' ').trim().toLowerCase()
}

/** Name keys for a full name: as written and in reversed word order. Needs two words or more. */
function nameKeys(fullName: string | null): string[] {
  const words = normaliseHebrewName(fullName ?? '').split(' ').filter(Boolean)
  if (words.length < 2) return []
  return [words.join(' '), [...words].reverse().join(' ')]
}

type Resolution =
  | { kind: 'matched'; responderId: string; by: 'callsign' | 'name' }
  | { kind: 'callsignChanged'; responderId: string; profileCallsign: string | null }
  | { kind: 'ambiguous'; candidateIds: string[] }
  | { kind: 'unmatched' }

function resolveRecord(
  record: LegacyFuelRecord,
  profiles: LegacyFuelProfile[],
  nameKeysByProfileId: Map<string, string[]>,
): Resolution {
  const callsign = record.callsign.trim()
  if (callsign) {
    const byCallsign = profiles.filter((p) => (p.callsign ?? '').trim() === callsign)
    if (byCallsign.length === 1) return { kind: 'matched', responderId: byCallsign[0]!.id, by: 'callsign' }
    if (byCallsign.length > 1) return { kind: 'ambiguous', candidateIds: byCallsign.map((p) => p.id) }
  }

  const wanted = nameKeys(record.fullName)
  if (wanted.length === 0) return { kind: 'unmatched' }
  const byName = profiles.filter((p) => nameKeysByProfileId.get(p.id)!.some((key) => wanted.includes(key)))
  if (byName.length === 0) return { kind: 'unmatched' }
  if (byName.length > 1) return { kind: 'ambiguous', candidateIds: byName.map((p) => p.id) }

  const only = byName[0]!
  const profileCallsign = (only.callsign ?? '').trim()
  if (callsign && callsign !== profileCallsign) {
    return { kind: 'callsignChanged', responderId: only.id, profileCallsign: only.callsign }
  }
  return { kind: 'matched', responderId: only.id, by: 'name' }
}

/** Callsign first, then full name in either order. Never guesses: several candidates or none are reported. */
export function matchLegacyFuelRecords(
  records: LegacyFuelRecord[],
  profiles: LegacyFuelProfile[],
): LegacyFuelMatchResult {
  const nameKeysByProfileId = new Map(profiles.map((p) => [p.id, nameKeys(p.full_name)]))
  const resolutions = records.map((record) => ({ record, resolution: resolveRecord(record, profiles, nameKeysByProfileId) }))

  // Two records on one profile would make the upsert hit the same row twice: report both.
  const recordsPerProfile = new Map<string, number>()
  for (const { resolution } of resolutions) {
    if (resolution.kind === 'matched' || resolution.kind === 'callsignChanged') {
      recordsPerProfile.set(resolution.responderId, (recordsPerProfile.get(resolution.responderId) ?? 0) + 1)
    }
  }

  const result: LegacyFuelMatchResult = { matched: [], callsignChanged: [], ambiguous: [], unmatched: [] }
  for (const { record, resolution } of resolutions) {
    if (resolution.kind === 'unmatched') {
      result.unmatched.push(record)
    } else if (resolution.kind === 'ambiguous') {
      result.ambiguous.push({ record, candidateIds: resolution.candidateIds })
    } else if (recordsPerProfile.get(resolution.responderId)! > 1) {
      result.ambiguous.push({ record, candidateIds: [resolution.responderId] })
    } else if (resolution.kind === 'matched') {
      result.matched.push({ record, responderId: resolution.responderId, by: resolution.by })
    } else {
      result.callsignChanged.push({ record, responderId: resolution.responderId, profileCallsign: resolution.profileCallsign })
    }
  }
  return result
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const sqlText = (value: string) => `'${value.replace(/'/g, "''")}'`

/** Idempotent upsert for the Q4 2026 opening balances. Only IDs, km and callsigns: no names, no ID numbers. */
export function buildLegacyBalancesSql(rows: LegacyBalanceRow[]): string {
  const values = rows.map((row) => {
    if (!UUID.test(row.responderId)) throw new Error('responderId is not a UUID')
    if (!Number.isFinite(row.balanceKm)) throw new Error('balanceKm is not a number')
    return `  ('${row.responderId}', ${row.balanceKm}, ${sqlText(row.legacyCallsign.trim())}, 2026, 4)`
  })
  if (values.length === 0) return '-- no balances to load\n'
  return [
    'insert into public.fuel_legacy_balances (responder_id, balance_km, legacy_callsign, opens_year, opens_quarter)',
    'values',
    values.join(',\n'),
    'on conflict (responder_id) do update set',
    '  balance_km = excluded.balance_km,',
    '  legacy_callsign = excluded.legacy_callsign,',
    '  opens_year = excluded.opens_year,',
    '  opens_quarter = excluded.opens_quarter;',
    '',
  ].join('\n')
}
