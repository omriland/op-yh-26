#!/usr/bin/env node
/**
 * Links the old system's fuel balances to Yahpaz profiles and writes the upsert
 * SQL. Read README.md in this folder first. Read-only: it never touches the
 * database and never reads .env files.
 *
 *   node scripts/legacy-fuel/build-balances.mjs <old-data.csv> <profiles.json> \
 *     [--litres-to-km] [--include-callsign-changed] [--out balances.sql]
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { parseCsv } from '../bulk-invite/lib.mjs'
import { KM_PER_LITER } from '../../src/lib/fuelQuarterMath.ts'
import { buildLegacyBalancesSql, matchLegacyFuelRecords } from '../../src/lib/legacyFuelMatch.ts'

const squash = (value) => String(value ?? '').toLowerCase().replace(/[\s"'״׳`_]/g, '')
const COLUMNS = {
  callsign: ['callsign', 'אוק', 'אותקריאה', 'כינוי'],
  fullName: ['full_name', 'name', 'שםמלא', 'שם'],
  firstName: ['first_name', 'שםפרטי'],
  lastName: ['last_name', 'שםמשפחה'],
  balance: ['balance', 'יתרה', 'יתרהבקמ', 'יתרהקמ', 'יתרהבליטרים', 'יתרהליטרים'],
}

function columnIndexes(header) {
  const squashed = header.map(squash)
  const find = (aliases) => squashed.findIndex((name) => aliases.includes(name))
  const index = Object.fromEntries(Object.entries(COLUMNS).map(([key, aliases]) => [key, find(aliases)]))
  if (index.balance === -1) throw new Error('No balance column (יתרה) in the old data header.')
  if (index.fullName === -1 && (index.firstName === -1 || index.lastName === -1)) {
    throw new Error('No name column (שם, or שם פרטי and שם משפחה) in the old data header.')
  }
  return index
}

/** CSV rows to records. The balance is km, or litres when `litresToKm` is set. */
function readRecords(rows, litresToKm) {
  const [header, ...body] = rows
  const index = columnIndexes(header)
  const cell = (row, key) => (index[key] === -1 ? '' : String(row[index[key]] ?? '').trim())
  const records = []
  const problems = []
  body.forEach((row, offset) => {
    if (row.every((value) => String(value).trim() === '')) return
    const fullName = index.fullName === -1 ? `${cell(row, 'firstName')} ${cell(row, 'lastName')}` : cell(row, 'fullName')
    const balance = Number(cell(row, 'balance').replace(/,/g, ''))
    if (!Number.isFinite(balance) || cell(row, 'balance') === '') {
      problems.push(`row ${offset + 2}: balance is not a number`)
      return
    }
    const balanceKm = litresToKm ? Math.round(balance * KM_PER_LITER * 100) / 100 : balance
    records.push({ callsign: cell(row, 'callsign'), fullName, balanceKm })
  })
  return { records, problems }
}

/** Report lines show callsign and balance only: no names, no ID numbers. */
const label = (record) => `${record.callsign || '(no callsign)'}  ${record.balanceKm} km`

function printReport(result, profileById) {
  console.log(`matched: ${result.matched.length}`)
  console.log(`callsign changed (check each one): ${result.callsignChanged.length}`)
  for (const { record, profileCallsign } of result.callsignChanged) {
    console.log(`  old ${label(record)}  -> Yahpaz callsign ${profileCallsign ?? '(none)'}`)
  }
  console.log(`ambiguous (decide each one): ${result.ambiguous.length}`)
  for (const { record, candidateIds } of result.ambiguous) {
    const candidates = candidateIds.map((id) => profileById.get(id)?.callsign ?? '(no callsign)').join(', ')
    console.log(`  old ${label(record)}  -> candidates: ${candidates}`)
  }
  console.log(`unmatched (no Yahpaz profile): ${result.unmatched.length}`)
  for (const record of result.unmatched) console.log(`  old ${label(record)}`)
}

try {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      'litres-to-km': { type: 'boolean', default: false },
      'include-callsign-changed': { type: 'boolean', default: false },
      out: { type: 'string', default: 'fuel_legacy_balances_data.sql' },
    },
    strict: true,
  })
  const [csvPath, profilesPath] = positionals
  if (!csvPath || !profilesPath) {
    throw new Error('Usage: node scripts/legacy-fuel/build-balances.mjs <old-data.csv> <profiles.json> [--litres-to-km] [--include-callsign-changed] [--out file.sql]')
  }

  const { records, problems } = readRecords(parseCsv(readFileSync(csvPath, 'utf8')), values['litres-to-km'])
  if (problems.length) throw new Error(`Old data has problems, nothing was written:\n  ${problems.join('\n  ')}`)
  const profiles = JSON.parse(readFileSync(profilesPath, 'utf8'))
  if (!Array.isArray(profiles)) throw new Error('The profiles file must be a JSON array of id, full_name, callsign, active.')

  const result = matchLegacyFuelRecords(records, profiles)
  const profileById = new Map(profiles.map((profile) => [profile.id, profile]))
  printReport(result, profileById)

  const toRow = ({ record, responderId }) => ({ responderId, balanceKm: record.balanceKm, legacyCallsign: record.callsign })
  const rows = [...result.matched, ...(values['include-callsign-changed'] ? result.callsignChanged : [])].map(toRow)
  writeFileSync(values.out, buildLegacyBalancesSql(rows))
  console.log(`\nwrote ${rows.length} balances to ${values.out}${values['litres-to-km'] ? ` (litres converted at ${KM_PER_LITER} km per litre)` : ''}`)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
