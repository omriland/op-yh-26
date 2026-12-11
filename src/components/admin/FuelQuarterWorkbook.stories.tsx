import type { Meta, StoryObj } from '@storybook/react-vite'
import { withMockTables } from '../../../.storybook/decorators/withMockTables'
import { buildFuelQuarterTables } from '../../stories/fixtures/admin'
import { FuelQuarterWorkbook } from './FuelQuarterWorkbook'

const meta = {
  title: 'Features/Admin/FuelQuarterWorkbook',
  component: FuelQuarterWorkbook,
  parameters: {
    auth: { role: 'admin' },
    docs: {
      description: {
        component:
          'Rows are planted in the offline Supabase mock for the current quarter. Saving and locking always fail in Storybook, because the mock rejects every write.',
      },
    },
  },
} satisfies Meta<typeof FuelQuarterWorkbook>

export default meta
type Story = StoryObj<typeof meta>

export const DraftWithRows: Story = {
  decorators: [withMockTables(buildFuelQuarterTables('draft'))],
}

export const LockedQuarter: Story = {
  decorators: [withMockTables(buildFuelQuarterTables('locked'))],
}

/** The mock returns no rows, so the workbook shows its empty state. */
export const Empty: Story = {}
