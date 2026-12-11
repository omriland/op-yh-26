import { useLayoutEffect, type ReactNode } from 'react'
import { clearMockTables, seedMockTables } from '../mocks/supabase'

export function SeededTables({ tables, children }: { tables: Record<string, unknown[]>; children: ReactNode }) {
  // Seed during render so the story's own effects already read the rows.
  seedMockTables(tables)
  useLayoutEffect(() => clearMockTables, [])
  return <>{children}</>
}
