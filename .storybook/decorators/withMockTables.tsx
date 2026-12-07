import type { Decorator } from '@storybook/react-vite'
import { SeededTables } from './SeededTables'

type MockTables = Record<string, unknown[]>

// Plants rows in the offline Supabase mock for one story. No network request is made.
export function withMockTables(tables: MockTables): Decorator {
  return (Story) => (
    <SeededTables tables={tables}>
      <Story />
    </SeededTables>
  )
}
