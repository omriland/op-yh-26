import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const repoRoot = resolve(import.meta.dirname, '../..')
const sql = readFileSync(
  resolve(repoRoot, 'supabase/migrations/20261209140100_vehicle_kinds_heavy_truck_order.sql'),
  'utf8',
)

const EXPECTED_ORDER: Array<[string, number]> = [
  ['פרטי ומסחרי עד 4 טון', 1],
  ['משא עד 7.5 טון ללא מערכת אוויר', 2],
  ['משא מעל 7.5 טון ועד 15 טון', 3],
  ['משא 2 סרנים מעל 15', 4],
  ['סמיטריילר או פולטריילר', 5],
  ['אוטובוס', 6],
  ['אופנוע', 7],
  ['הפוך', 8],
  ['אחר', 9],
  ['שרוף', 10],
  ['רכב על מעקה', 11],
  ['משא 3 סרנים ומעלה', 12],
  ["רכב אחר - גולפית, מכונה ניידת וכו'", 13],
  ['קראוון', 14],
  ['עגלת נגרר', 15],
  ['מיניבוס', 16],
]

function readNamePairs(source: string): Array<[string, number]> {
  const pairPattern = /\(\s*'((?:[^']|'')*)'\s*,\s*(\d+)\s*\)/g
  return [...source.matchAll(pairPattern)].map(
    (match) => [match[1].replace(/''/g, "'"), Number(match[2])] as [string, number],
  )
}

describe('vehicle kinds heavy truck order migration', () => {
  it('lists exactly the 16 car types in the agreed order', () => {
    expect(readNamePairs(sql)).toEqual(EXPECTED_ORDER)
  })

  it('updates by name, skips rows already in place and touches nothing else', () => {
    expect(sql).toContain('update public.vehicle_kinds')
    expect(sql).toContain('where vk.name = v.name')
    expect(sql).toContain('vk.sort_order is distinct from v.sort_order')
    expect(sql).not.toMatch(/\binsert\b/i)
    expect(sql).not.toMatch(/\bdelete\b/i)
    expect(sql).not.toMatch(/alter\s+table/i)
    expect(sql).not.toContain('update public.events')
  })
})
