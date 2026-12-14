import type { Meta, StoryObj } from '@storybook/react-vite'
import { withMockTables } from '../../../.storybook/decorators/withMockTables'
import { buildFuelQuarterTables } from '../../stories/fixtures/admin'
import { FuelUsagePanel } from './FuelUsagePanel'

const meta = {
  title: 'Features/Admin/FuelUsagePanel',
  component: FuelUsagePanel,
  parameters: { auth: { role: 'admin' } },
} satisfies Meta<typeof FuelUsagePanel>

export default meta
type Story = StoryObj<typeof meta>

/** Rows come from the offline mock, never from Supabase. */
export const WithRows: Story = {
  decorators: [withMockTables(buildFuelQuarterTables('draft'))],
}

/** The mock answers with no rows, so the panel shows its empty state. */
export const Empty: Story = {}
